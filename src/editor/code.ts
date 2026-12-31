import {BlockNoteSchema,createCodeBlockSpec,defaultBlockSpecs} from '@blocknote/core'
import {SyntaxHighlightingExtension} from '@blocknote/core/extensions'

// Keep grammar imports literal so each one can be loaded locally on demand.
const languages = {
  asm: {name:'Assembly', aliases:["asm","assembly"], load:()=>import('@shikijs/langs-precompiled/asm')},
  astro: {name:'Astro', aliases:["astro"], load:()=>import('@shikijs/langs-precompiled/astro')},
  batch: {name:'Batch', aliases:["batch","bat","cmd"], load:()=>import('@shikijs/langs-precompiled/batch')},
  c: {name:'C', aliases:["c"], load:()=>import('@shikijs/langs-precompiled/c')},
  cpp: {name:'C++', aliases:["cpp","c++"], load:()=>import('@shikijs/langs-precompiled/cpp')},
  asciidoc: {name:'AsciiDoc', aliases:["asciidoc","adoc"], load:()=>import('@shikijs/langs-precompiled/asciidoc')},
  bash: {name:'Bash', aliases:["bash","sh","shell","zsh"], load:()=>import('@shikijs/langs-precompiled/shellscript')},
  clojure: {name:'Clojure', aliases:["clojure","clj"], load:()=>import('@shikijs/langs-precompiled/clojure')},
  cobol: {name:'COBOL', aliases:["cobol"], load:()=>import('@shikijs/langs-precompiled/cobol')},
  css: {name:'CSS', aliases:["css"], load:()=>import('@shikijs/langs-precompiled/css')},
  d: {name:'D', aliases:["d"], load:()=>import('@shikijs/langs-precompiled/d')},
  dart: {name:'Dart', aliases:["dart"], load:()=>import('@shikijs/langs-precompiled/dart')},
  diff: {name:'Diff', aliases:["diff","patch"], load:()=>import('@shikijs/langs-precompiled/diff')},
  dockerfile: {name:'Dockerfile', aliases:["dockerfile","docker"], load:()=>import('@shikijs/langs-precompiled/dockerfile')},
  elixir: {name:'Elixir', aliases:["elixir"], load:()=>import('@shikijs/langs-precompiled/elixir')},
  gdscript: {name:'GDScript', aliases:["gdscript"], load:()=>import('@shikijs/langs-precompiled/gdscript')},
  go: {name:'Go', aliases:["go","golang"], load:()=>import('@shikijs/langs-precompiled/go')},
  graphql: {name:'GraphQL', aliases:["graphql","gql"], load:()=>import('@shikijs/langs-precompiled/graphql')},
  groovy: {name:'Groovy', aliases:["groovy"], load:()=>import('@shikijs/langs-precompiled/groovy')},
  haskell: {name:'Haskell', aliases:["haskell","hs"], load:()=>import('@shikijs/langs-precompiled/haskell')},
  hcl: {name:'HCL', aliases:["hcl"], load:()=>import('@shikijs/langs-precompiled/hcl')},
  html: {name:'HTML', aliases:["html"], load:()=>import('@shikijs/langs-precompiled/html')},
  http: {name:'HTTP', aliases:["http"], load:()=>import('@shikijs/langs-precompiled/http')},
  ini: {name:'INI', aliases:["ini"], load:()=>import('@shikijs/langs-precompiled/ini')},
  json: {name:'JSON', aliases:["json"], load:()=>import('@shikijs/langs-precompiled/json')},
  json5: {name:'JSON5', aliases:["json5"], load:()=>import('@shikijs/langs-precompiled/json5')},
  java: {name:'Java', aliases:["java"], load:()=>import('@shikijs/langs-precompiled/java')},
  javascript: {name:'JavaScript', aliases:["javascript","js"], load:()=>import('@shikijs/langs-precompiled/javascript')},
  julia: {name:'Julia', aliases:["julia","jl"], load:()=>import('@shikijs/langs-precompiled/julia')},
  kotlin: {name:'Kotlin', aliases:["kotlin","kt","kts"], load:()=>import('@shikijs/langs-precompiled/kotlin')},
  latex: {name:'LaTeX', aliases:["latex","tex"], load:()=>import('@shikijs/langs-precompiled/latex')},
  less: {name:'Less', aliases:["less"], load:()=>import('@shikijs/langs-precompiled/less')},
  lua: {name:'Lua', aliases:["lua"], load:()=>import('@shikijs/langs-precompiled/lua')},
  makefile: {name:'Makefile', aliases:["makefile","make"], load:()=>import('@shikijs/langs-precompiled/makefile')},
  markdown: {name:'Markdown', aliases:["markdown","md"], load:()=>import('@shikijs/langs-precompiled/markdown')},
  matlab: {name:'MATLAB', aliases:["matlab","m"], load:()=>import('@shikijs/langs-precompiled/matlab')},
  mermaid: {name:'Mermaid', aliases:["mermaid"], load:()=>import('@shikijs/langs-precompiled/mermaid')},
  nginx: {name:'Nginx', aliases:["nginx"], load:()=>import('@shikijs/langs-precompiled/nginx')},
  nix: {name:'Nix', aliases:["nix"], load:()=>import('@shikijs/langs-precompiled/nix')},
  objc: {name:'Objective-C', aliases:["objc","objective-c"], load:()=>import('@shikijs/langs-precompiled/objc')},
  ocaml: {name:'OCaml', aliases:["ocaml","ml"], load:()=>import('@shikijs/langs-precompiled/ocaml')},
  openscad: {name:'OpenSCAD', aliases:["openscad","scad"], load:()=>import('@shikijs/langs-precompiled/openscad')},
  pascal: {name:'Pascal', aliases:["pascal","pas"], load:()=>import('@shikijs/langs-precompiled/pascal')},
  perl: {name:'Perl', aliases:["perl","pl"], load:()=>import('@shikijs/langs-precompiled/perl')},
  php: {name:'PHP', aliases:["php"], load:()=>import('@shikijs/langs-precompiled/php')},
  powershell: {name:'PowerShell', aliases:["powershell","ps1","pwsh"], load:()=>import('@shikijs/langs-precompiled/powershell')},
  prisma: {name:'Prisma', aliases:["prisma"], load:()=>import('@shikijs/langs-precompiled/prisma')},
  protobuf: {name:'Protocol Buffers', aliases:["protobuf","proto"], load:()=>import('@shikijs/langs-precompiled/protobuf')},
  python: {name:'Python', aliases:["python","py"], load:()=>import('@shikijs/langs-precompiled/python')},
  r: {name:'R', aliases:["r"], load:()=>import('@shikijs/langs-precompiled/r')},
  racket: {name:'Racket', aliases:["racket"], load:()=>import('@shikijs/langs-precompiled/racket')},
  regex: {name:'Regex', aliases:["regex","regexp"], load:()=>import('@shikijs/langs-precompiled/regex')},
  ruby: {name:'Ruby', aliases:["ruby","rb"], load:()=>import('@shikijs/langs-precompiled/ruby')},
  rust: {name:'Rust', aliases:["rust","rs"], load:()=>import('@shikijs/langs-precompiled/rust')},
  sass: {name:'Sass', aliases:["sass"], load:()=>import('@shikijs/langs-precompiled/sass')},
  scala: {name:'Scala', aliases:["scala"], load:()=>import('@shikijs/langs-precompiled/scala')},
  scss: {name:'SCSS', aliases:["scss"], load:()=>import('@shikijs/langs-precompiled/scss')},
  shellscript: {name:'Shell', aliases:["shellscript"], load:()=>import('@shikijs/langs-precompiled/shellscript')},
  solidity: {name:'Solidity', aliases:["solidity","sol"], load:()=>import('@shikijs/langs-precompiled/solidity')},
  sql: {name:'SQL', aliases:["sql"], load:()=>import('@shikijs/langs-precompiled/sql')},
  svelte: {name:'Svelte', aliases:["svelte"], load:()=>import('@shikijs/langs-precompiled/svelte')},
  swift: {name:'Swift', aliases:["swift"], load:()=>import('@shikijs/langs-precompiled/swift')},
  systemverilog: {name:'SystemVerilog', aliases:["systemverilog","sv"], load:()=>import('@shikijs/langs-precompiled/systemverilog')},
  toml: {name:'TOML', aliases:["toml"], load:()=>import('@shikijs/langs-precompiled/toml')},
  tsx: {name:'TSX', aliases:["tsx"], load:()=>import('@shikijs/langs-precompiled/tsx')},
  typescript: {name:'TypeScript', aliases:["typescript","ts"], load:()=>import('@shikijs/langs-precompiled/typescript')},
  verilog: {name:'Verilog', aliases:["verilog","v"], load:()=>import('@shikijs/langs-precompiled/verilog')},
  vhdl: {name:'VHDL', aliases:["vhdl"], load:()=>import('@shikijs/langs-precompiled/vhdl')},
  vue: {name:'Vue', aliases:["vue"], load:()=>import('@shikijs/langs-precompiled/vue')},
  xml: {name:'XML', aliases:["xml"], load:()=>import('@shikijs/langs-precompiled/xml')},
  yaml: {name:'YAML', aliases:["yaml","yml"], load:()=>import('@shikijs/langs-precompiled/yaml')},
  zig: {name:'Zig', aliases:["zig"], load:()=>import('@shikijs/langs-precompiled/zig')},
  jsx: {name:'JSX', aliases:["jsx"], load:()=>import('@shikijs/langs-precompiled/jsx')},
  csharp: {name:'C#', aliases:["csharp","cs","c#"], load:()=>import('@shikijs/langs-precompiled/csharp')},
  cmake: {name:'CMake', aliases:["cmake"], load:()=>import('@shikijs/langs-precompiled/cmake')},
}
const supportedLanguages = {
  text:{name:'纯文本 / ASCII',aliases:['text','txt','plaintext','ascii','ascll']},
  ...Object.fromEntries(Object.entries(languages).sort(([,a],[,b])=>a.name.localeCompare(b.name,'en',{sensitivity:'base'})))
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
