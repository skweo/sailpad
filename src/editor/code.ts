import {BlockNoteSchema,createCodeBlockSpec,defaultBlockSpecs} from '@blocknote/core'
import {SyntaxHighlightingExtension} from '@blocknote/core/extensions'

// Keep grammar imports literal so each one can be loaded locally on demand.
const languages = {
  c: {name:'C', aliases:["c"], load:()=>import('@shikijs/langs-precompiled/c')},
  cpp: {name:'C++', aliases:["cpp","c++"], load:()=>import('@shikijs/langs-precompiled/cpp')},
  python: {name:'Python', aliases:["python","py"], load:()=>import('@shikijs/langs-precompiled/python')},
  matlab: {name:'MATLAB', aliases:["matlab","m"], load:()=>import('@shikijs/langs-precompiled/matlab')},
  html: {name:'HTML', aliases:["html"], load:()=>import('@shikijs/langs-precompiled/html')},
  shellscript: {name:'Bash', aliases:["shellscript","bash","sh","shell","zsh"], load:()=>import('@shikijs/langs-precompiled/shellscript')},
  go: {name:'Go', aliases:["go","golang"], load:()=>import('@shikijs/langs-precompiled/go')},
  asciidoc: {name:'AsciiDoc', aliases:["asciidoc","adoc"], load:()=>import('@shikijs/langs-precompiled/asciidoc')},
  css: {name:'CSS', aliases:["css"], load:()=>import('@shikijs/langs-precompiled/css')},
  json: {name:'JSON', aliases:["json"], load:()=>import('@shikijs/langs-precompiled/json')},
  markdown: {name:'Markdown', aliases:["markdown","md"], load:()=>import('@shikijs/langs-precompiled/markdown')},
  r: {name:'R', aliases:["r"], load:()=>import('@shikijs/langs-precompiled/r')},
  rust: {name:'Rust', aliases:["rust","rs"], load:()=>import('@shikijs/langs-precompiled/rust')},
  php: {name:'PHP', aliases:["php"], load:()=>import('@shikijs/langs-precompiled/php')},
  powershell: {name:'PowerShell', aliases:["powershell","ps1","pwsh"], load:()=>import('@shikijs/langs-precompiled/powershell')},
  javascript: {name:'JavaScript', aliases:["javascript","js"], load:()=>import('@shikijs/langs-precompiled/javascript')},
  typescript: {name:'TypeScript', aliases:["typescript","ts"], load:()=>import('@shikijs/langs-precompiled/typescript')},
  jsx: {name:'JSX', aliases:["jsx"], load:()=>import('@shikijs/langs-precompiled/jsx')},
  tsx: {name:'TSX', aliases:["tsx"], load:()=>import('@shikijs/langs-precompiled/tsx')},
  java: {name:'Java', aliases:["java"], load:()=>import('@shikijs/langs-precompiled/java')},
  csharp: {name:'C#', aliases:["csharp","cs","c#"], load:()=>import('@shikijs/langs-precompiled/csharp')},
  latex: {name:'LaTeX', aliases:["latex","tex"], load:()=>import('@shikijs/langs-precompiled/latex')},
  sql: {name:'SQL', aliases:["sql"], load:()=>import('@shikijs/langs-precompiled/sql')},
  yaml: {name:'YAML', aliases:["yaml","yml"], load:()=>import('@shikijs/langs-precompiled/yaml')},
  xml: {name:'XML', aliases:["xml"], load:()=>import('@shikijs/langs-precompiled/xml')},
  kotlin: {name:'Kotlin', aliases:["kotlin","kt","kts"], load:()=>import('@shikijs/langs-precompiled/kotlin')},
  swift: {name:'Swift', aliases:["swift"], load:()=>import('@shikijs/langs-precompiled/swift')},
  dart: {name:'Dart', aliases:["dart"], load:()=>import('@shikijs/langs-precompiled/dart')},
  ruby: {name:'Ruby', aliases:["ruby","rb"], load:()=>import('@shikijs/langs-precompiled/ruby')},
  lua: {name:'Lua', aliases:["lua"], load:()=>import('@shikijs/langs-precompiled/lua')},
  perl: {name:'Perl', aliases:["perl","pl"], load:()=>import('@shikijs/langs-precompiled/perl')},
  scala: {name:'Scala', aliases:["scala"], load:()=>import('@shikijs/langs-precompiled/scala')},
  haskell: {name:'Haskell', aliases:["haskell","hs"], load:()=>import('@shikijs/langs-precompiled/haskell')},
  elixir: {name:'Elixir', aliases:["elixir"], load:()=>import('@shikijs/langs-precompiled/elixir')},
  groovy: {name:'Groovy', aliases:["groovy"], load:()=>import('@shikijs/langs-precompiled/groovy')},
  graphql: {name:'GraphQL', aliases:["graphql","gql"], load:()=>import('@shikijs/langs-precompiled/graphql')},
  vue: {name:'Vue', aliases:["vue"], load:()=>import('@shikijs/langs-precompiled/vue')},
  svelte: {name:'Svelte', aliases:["svelte"], load:()=>import('@shikijs/langs-precompiled/svelte')},
  astro: {name:'Astro', aliases:["astro"], load:()=>import('@shikijs/langs-precompiled/astro')},
  dockerfile: {name:'Dockerfile', aliases:["dockerfile","docker"], load:()=>import('@shikijs/langs-precompiled/dockerfile')},
  nginx: {name:'Nginx', aliases:["nginx"], load:()=>import('@shikijs/langs-precompiled/nginx')},
  cmake: {name:'CMake', aliases:["cmake"], load:()=>import('@shikijs/langs-precompiled/cmake')},
  makefile: {name:'Makefile', aliases:["makefile","make"], load:()=>import('@shikijs/langs-precompiled/makefile')},
  toml: {name:'TOML', aliases:["toml"], load:()=>import('@shikijs/langs-precompiled/toml')},
  ini: {name:'INI', aliases:["ini"], load:()=>import('@shikijs/langs-precompiled/ini')},
  diff: {name:'Diff', aliases:["diff","patch"], load:()=>import('@shikijs/langs-precompiled/diff')},
  protobuf: {name:'Protocol Buffers', aliases:["protobuf","proto"], load:()=>import('@shikijs/langs-precompiled/protobuf')},
  solidity: {name:'Solidity', aliases:["solidity","sol"], load:()=>import('@shikijs/langs-precompiled/solidity')},
  verilog: {name:'Verilog', aliases:["verilog","v"], load:()=>import('@shikijs/langs-precompiled/verilog')},
  systemverilog: {name:'SystemVerilog', aliases:["systemverilog","sv"], load:()=>import('@shikijs/langs-precompiled/systemverilog')},
  vhdl: {name:'VHDL', aliases:["vhdl"], load:()=>import('@shikijs/langs-precompiled/vhdl')},
  julia: {name:'Julia', aliases:["julia","jl"], load:()=>import('@shikijs/langs-precompiled/julia')},
  zig: {name:'Zig', aliases:["zig"], load:()=>import('@shikijs/langs-precompiled/zig')},
  openscad: {name:'OpenSCAD', aliases:["openscad","scad"], load:()=>import('@shikijs/langs-precompiled/openscad')},
}
const supportedLanguages = {
  text:{name:'纯文本 / ASCII',aliases:['text','txt','plaintext','ascii','ascll']},
  ...languages
}
export const schema=BlockNoteSchema.create({
  blockSpecs:{...defaultBlockSpecs,codeBlock:createCodeBlockSpec({defaultLanguage:'text',supportedLanguages})}
})

async function makeHighlighter(){
  const [{createBundledHighlighter},{createJavaScriptRegexEngine}]=await Promise.all([
    import('@shikijs/core'),import('@shikijs/engine-javascript')
  ])
  const create=createBundledHighlighter({
    langs:Object.fromEntries(Object.values(languages).flatMap(({aliases,load})=>aliases.map(id=>[id,load]))),
    themes:{
      'github-dark':()=>import('@shikijs/themes/github-dark'),
      'github-light':()=>import('@shikijs/themes/github-light')
    },
    engine:()=>createJavaScriptRegexEngine()
  })
  return create({langs:[],themes:['github-dark','github-light']})
}
let highlighter:ReturnType<typeof makeHighlighter>|undefined
export const highlight=SyntaxHighlightingExtension({createHighlighter:()=>highlighter??=makeHighlighter()})
