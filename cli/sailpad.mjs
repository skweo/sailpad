#!/usr/bin/env node
import { randomUUID } from 'node:crypto'
import { readFile, readdir, rename, writeFile } from 'node:fs/promises'
import path from 'node:path'
import process from 'node:process'

const marker = /^<!-- sailpad-note:([A-Za-z0-9+/=]+) -->\r?$/m

function usage() {
  return `Sailpad CLI

Usage:
  sailpad list --workspace <directory> [--json]
  sailpad search <query> --workspace <directory> [--json]
  sailpad read <id-or-title> --workspace <directory> [--json]
  sailpad new --workspace <directory> --title <title> [--text <text>]
  sailpad append <id-or-title> --workspace <directory> --text <text>
  sailpad export --workspace <directory> [--format markdown|json] [--output <file>]

You can set SAILPAD_WORKSPACE instead of passing --workspace.
`
}

function parseArgs(argv) {
  const [command, ...rest] = argv
  const positionals = []
  const options = {}
  for (let i = 0; i < rest.length; i++) {
    const arg = rest[i]
    if (arg === '--json') options.json = true
    else if (['--workspace', '--title', '--text', '--format', '--output', '--folder'].includes(arg)) {
      if (!rest[i + 1] || rest[i + 1].startsWith('--')) throw new Error(`缺少 ${arg} 的值。`)
      options[arg.slice(2)] = rest[++i]
    } else if (arg.startsWith('--')) throw new Error(`未知选项：${arg}`)
    else positionals.push(arg)
  }
  return { command, positionals, options }
}

function decodeFile(content, file) {
  const found = content.match(marker)
  if (!found) return undefined
  try {
    const stored = JSON.parse(Buffer.from(found[1], 'base64').toString('utf8'))
    if (!stored?.note || typeof stored.note.id !== 'string' || !Array.isArray(stored.note.body) || typeof stored.markdown !== 'string') return undefined
    const title = content.slice(found.index + found[0].length).match(/^\s*#\s+(.+?)\s*$/m)?.[1]
    return { note: title ? { ...stored.note, title } : stored.note, markdown: stored.markdown, file }
  } catch {
    return undefined
  }
}

async function loadWorkspace(directory) {
  if (!directory) throw new Error('请通过 --workspace 或 SAILPAD_WORKSPACE 指定项目工作区。')
  const root = path.resolve(directory)
  const entries = await readdir(root, { withFileTypes: true }).catch(() => { throw new Error(`无法读取工作区：${root}`) })
  const notes = []
  for (const entry of entries) {
    if (!entry.isFile() || !entry.name.toLowerCase().endsWith('.md')) continue
    const file = path.join(root, entry.name)
    const content = await readFile(file, 'utf8').catch(() => '')
    const item = decodeFile(content, file)
    if (item) notes.push({ ...item, content })
  }
  return { root, notes: notes.sort((a, b) => (b.note.updated || 0) - (a.note.updated || 0)) }
}

function noteSummary(item) {
  const { note } = item
  return { id: note.id, title: note.title || '无标题笔记', folder: note.folder, tags: note.tags || '', updated: note.updated, file: path.basename(item.file) }
}

function resolveNote(notes, selector) {
  const exact = notes.filter(item => item.note.id === selector || item.note.title === selector)
  if (exact.length === 1) return exact[0]
  if (exact.length > 1) throw new Error(`找到多篇同名笔记「${selector}」，请改用笔记 ID。`)
  const partial = notes.filter(item => item.note.title?.toLowerCase().includes(selector.toLowerCase()))
  if (partial.length === 1) return partial[0]
  if (partial.length > 1) throw new Error(`标题「${selector}」匹配多篇笔记，请输入更完整的标题或笔记 ID。`)
  throw new Error(`找不到笔记：${selector}`)
}

function bodyText(note) {
  const blocks = note.body || []
  const lines = []
  function walk(items, depth = 0) {
    for (const block of items) {
      const content = Array.isArray(block.content)
        ? block.content.map(part => typeof part === 'string' ? part : part?.text || '').join('')
        : typeof block.content === 'string' ? block.content : ''
      if (block.type === 'heading') lines.push(`${'#'.repeat(Math.min(6, block.props?.level || 1))} ${content}`)
      else if (block.type === 'codeBlock') lines.push(`\`\`\`${block.props?.language || ''}\n${content}\n\`\`\``)
      else if (block.type === 'bulletListItem') lines.push(`${'  '.repeat(depth)}- ${content}`)
      else if (block.type === 'checkListItem') lines.push(`${'  '.repeat(depth)}- [${block.props?.checked ? 'x' : ' '}] ${content}`)
      else if (block.type === 'numberedListItem') lines.push(`${'  '.repeat(depth)}1. ${content}`)
      else if (block.type === 'horizontalRule') lines.push('---')
      else if (block.type === 'image') lines.push(block.props?.url ? `![${block.props?.caption || ''}](${block.props.url})` : '')
      else if (block.type === 'table') lines.push('[表格]')
      else if (block.type === 'toggleListItem') lines.push(`${content}${block.children?.length ? '\n' : ''}`)
      else lines.push(content)
      if (block.children?.length) walk(block.children, depth + 1)
    }
  }
  walk(blocks)
  return lines.join('\n').trimEnd()
}

function visibleBody(item) {
  const content = item.content.replace(/\r\n?/g, '\n')
  const found = content.match(marker)
  if (!found) return item.markdown
  const afterMarker = content.slice(found.index + found[0].length).replace(/^\n+/, '')
  const titleEnd = afterMarker.indexOf('\n')
  if (titleEnd < 0 || !afterMarker.slice(0, titleEnd).startsWith('# ')) return item.markdown
  return afterMarker.slice(titleEnd).replace(/^\n+/, '').trimEnd()
}

function encodeNote(note, markdown) {
  const metadata = Buffer.from(JSON.stringify({ note, markdown }), 'utf8').toString('base64')
  return `<!-- sailpad-note:${metadata} -->\n\n# ${note.title || '无标题笔记'}\n\n${markdown}\n`
}

function filenameFor(title, id) {
  const safe = title.trim().replace(/[\\/:*?"<>|\u0000-\u001f]/g, ' ').replace(/\s+/g, ' ').slice(0, 80) || '无标题笔记'
  return `${safe}--${id.replaceAll('-', '')}.md`
}

function paragraph(text) {
  return { type: 'paragraph', content: text ? [{ type: 'text', text }] : undefined }
}

async function writeNote(root, note, markdown = bodyText(note)) {
  const file = path.join(root, filenameFor(note.title || '', note.id))
  const temporary = path.join(root, `.sailpad-${note.id}.tmp`)
  await writeFile(temporary, encodeNote(note, markdown), 'utf8')
  await rename(temporary, file)
  return file
}

function print(value, json = false) {
  process.stdout.write(`${json ? JSON.stringify(value, null, 2) : value}\n`)
}

async function main() {
  const { command, positionals, options } = parseArgs(process.argv.slice(2))
  if (!command || command === 'help' || command === '--help' || command === '-h') return print(usage())
  const workspace = options.workspace || process.env.SAILPAD_WORKSPACE
  const { root, notes } = await loadWorkspace(workspace)

  if (command === 'list') {
    const result = notes.filter(item => !item.note.trash).map(noteSummary)
    return print(options.json ? result : result.map(item => `${item.title}\t${item.id}\t${item.file}`).join('\n') || '工作区里还没有 Sailpad 笔记。', options.json)
  }
  if (command === 'search') {
    const query = positionals.join(' ').trim().toLowerCase()
    if (!query) throw new Error('请提供搜索词。')
    const terms = query.split(/\s+/)
    const matches = notes.filter(item => {
      if (item.note.trash) return false
      const haystack = [item.note.title, item.note.folder, item.note.tags, visibleBody(item)].join('\n').toLowerCase()
      return terms.every(term => haystack.includes(term))
    }).map(noteSummary)
    return print(options.json ? matches : matches.map(item => `${item.title}\t${item.id}\t${item.file}`).join('\n') || '没有找到匹配的笔记。', options.json)
  }
  if (command === 'read') {
    const item = resolveNote(notes, positionals.join(' '))
    const body = visibleBody(item)
    return print(options.json ? { ...item.note, markdown: body } : `# ${item.note.title || '无标题笔记'}${body ? `\n\n${body}` : ''}`, options.json)
  }
  if (command === 'new') {
    if (!options.title?.trim()) throw new Error('请通过 --title 提供笔记标题。')
    const id = randomUUID()
    const note = { id, folder: options.folder || path.basename(root), title: options.title.trim(), updated: Date.now(), favorite: false, trash: false, cover: false, body: options.text ? [paragraph(options.text)] : [{ type: 'paragraph' }] }
    const file = await writeNote(root, note)
    return print({ id, title: note.title, file }, true)
  }
  if (command === 'append') {
    const text = options.text
    if (!text) throw new Error('请通过 --text 提供要追加的内容。')
    const item = resolveNote(notes, positionals.join(' '))
    if (visibleBody(item) !== item.markdown) throw new Error('这篇笔记的 Markdown 正文已在 Sailpad 外部修改。请先在 Sailpad 打开并保存，再追加内容。')
    if (item.note.pdf) throw Error('PDF 为只读，请向笔记追加内容')
    const note = { ...item.note, updated: Date.now(), body: [...item.note.body, ...text.split(/\r?\n/).map(paragraph)] }
    const oldMarkdown = visibleBody(item)
    const addedMarkdown = text.replace(/\r\n?/g, '\n')
    const file = await writeNote(root, note, [oldMarkdown, addedMarkdown].filter(Boolean).join('\n\n'))
    return print({ id: note.id, title: note.title, file }, true)
  }
  if (command === 'export') {
    const format = options.format || 'markdown'
    if (!['markdown', 'json'].includes(format)) throw new Error('--format 只支持 markdown 或 json。')
    const active = notes.filter(item => !item.note.trash)
    if (format === 'json' && active.some(item => visibleBody(item) !== item.markdown)) throw new Error('工作区里有在 Sailpad 外部修改过正文的笔记。请先在 Sailpad 打开并保存，再导出 JSON。')
    const output = format === 'json'
      ? JSON.stringify({ format: 'note-one/1', notes: active.map(item => item.note) }, null, 2)
      : active.map(item => `# ${item.note.title || '无标题笔记'}${visibleBody(item) ? `\n\n${visibleBody(item)}` : ''}`).join('\n\n---\n\n')
    if (options.output) {
      await writeFile(path.resolve(options.output), `${output}\n`, 'utf8')
      return print(path.resolve(options.output))
    }
    return print(output)
  }
  throw new Error(`未知命令：${command}\n\n${usage()}`)
}

main().catch(error => {
  process.stderr.write(`sailpad: ${error instanceof Error ? error.message : String(error)}\n`)
  process.exitCode = 1
})
