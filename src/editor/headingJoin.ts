import { closeHistory } from '@tiptap/pm/history'
import { TextSelection, type EditorState, type Transaction } from '@tiptap/pm/state'

type JoinDirection = 'backward' | 'forward'

/** Remove only the empty paragraph separating a caret from a heading. */
export function removeBlankBeforeHeading(state: EditorState, direction: JoinDirection): Transaction | null {
  const { selection } = state
  if (!(selection instanceof TextSelection) || !selection.empty || selection.$from.depth < 3) return null

  const $from = selection.$from
  const current = $from.node(-1)
  const parent = $from.node(-2)
  if (current.type.name !== 'blockContainer' || parent.type.name !== 'blockGroup') return null

  const index = $from.index(-2)
  const currentStart = $from.before($from.depth - 1)
  const candidateIndex = direction === 'backward' ? index - 1 : index + 1
  if (candidateIndex < 0 || candidateIndex >= parent.childCount) return null

  const candidate = parent.child(candidateIndex)
  const blank = direction === 'backward' ? candidate : current
  const blankContent = blank.firstChild
  const emptyParagraph = blankContent?.type.name === 'paragraph' && blankContent.content.size === 0 && blank.childCount === 1
  const heading = direction === 'backward' ? current.firstChild : candidate.firstChild
  if (!emptyParagraph || heading?.type.name !== 'heading') return null
  if (direction === 'backward' && $from.parentOffset !== 0) return null

  const blankStart = direction === 'backward' ? currentStart - candidate.nodeSize : currentStart
  const tr = closeHistory(state.tr.delete(blankStart, blankStart + blank.nodeSize))
  tr.setSelection(TextSelection.create(tr.doc, blankStart + 2))
  return tr
}
