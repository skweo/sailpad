// Loaded inside the opaque-origin iframe only. Never navigate to a local path or a URL.
(() => {
  const web=document.currentScript.hasAttribute('data-web')
  const send=(type,href)=>parent.postMessage({type,href},'*')
  const stop=e=>{e.preventDefault();e.stopImmediatePropagation()}
  document.addEventListener('pointerdown',()=>send('archify-focus'),true)
  document.addEventListener('dragover',e=>{if(e.dataTransfer.types.includes('Files'))e.preventDefault()})
  document.addEventListener('drop',e=>{
    if(!e.dataTransfer.files.length)return
    stop(e)
    parent.postMessage({type:'archify-drop',files:Array.from(e.dataTransfer.files)},'*')
  })
  function link(e){
    if(web){
      const a=e.target.closest('a,area')
      if(!a)return
      stop(e)
      const href=a.getAttribute('data-sailpad-link')
      if(!href||e.type!=='click')return
      if(href.startsWith('#'))revealFragment(href.slice(1))
      else send('archify-link',href)
      return
    }
    const target=e.target.closest('a,#btn-parent-back')
    const node=e.target.closest('[data-node-id]')
    if(!target&&!(node&&(e.type==='dblclick'||e.ctrlKey||e.metaKey)))return
    let href=target?.getAttribute('data-archify-authored-href')||target?.getAttribute('href')||target?.getAttribute('data-parent-href')
    if(!target){
      try{href=JSON.parse(node.getAttribute('data-node-drilldowns'))?.[0]?.href}catch{}
      if(!href)return
    }
    stop(e)
    if(href&&e.type!=='auxclick'&&!(target&&e.type==='dblclick'))send('archify-link',href)
  }
  for(const event of ['click','auxclick','dblclick'])document.addEventListener(event,link,true)
  document.addEventListener('keydown',e=>{
    if(e.isComposing)return
    if((e.ctrlKey||e.metaKey)&&!e.shiftKey&&((!e.altKey&&e.code==='KeyK')||(e.altKey&&e.code==='KeyS'))){
      stop(e)
      if(!e.repeat)send(e.altKey?'archify-split':'archify-search')
      return
    }
    if(web){
      if(e.key==='Enter'&&e.target.closest('[data-sailpad-link]')){
        stop(e)
        e.target.dispatchEvent(new MouseEvent('click',{bubbles:true,cancelable:true}))
      }
      return
    }
    if(e.key.toLowerCase()==='e'&&!e.ctrlKey&&!e.metaKey&&!e.target.closest('input,textarea'))stop(e)
  },true)
  function reveal(el){
    if(!el)return
    for(let d=el.closest('details');d;d=d.parentElement?.closest('details'))d.open=true
    el.scrollIntoView({block:'start',inline:'nearest'})
  }
  function revealFragment(fragment){
    if(!fragment){scrollTo(0,0);return}
    let name=fragment
    try{name=decodeURIComponent(fragment)}catch{}
    reveal(document.getElementById(name)||document.getElementsByName(name)[0]||
      document.querySelector('[data-sailpad-anchor="'+CSS.escape(name)+'"]'))
  }
  document.addEventListener('DOMContentLoaded',()=>{
    if(web){
      let pending=false
      window.addEventListener('scroll',()=>{
        if(pending)return
        pending=true
        requestAnimationFrame(()=>{
          pending=false
          parent.postMessage({type:'web-scroll',top:scrollY},'*')
        })
      })
      window.addEventListener('message',e=>{
        if(e.source!==parent||e.data?.type!=='sailpad-view')return
        const {node,fragment,top}=e.data
        if(fragment!==undefined)revealFragment(fragment)
        else if(node)reveal(document.querySelector('[data-sailpad-index="'+CSS.escape(node)+'"]'))
        else if(top)scrollTo({top,behavior:'instant'})
        send('sailpad-applied')
      })
      return
    }
    const style=document.createElement('style')
    style.textContent=`
      .page-feedback,#btn-export,#btn-focus-copy,#btn-edit,.export-menu{display:none!important}
      html{scrollbar-width:thin;scrollbar-color:color-mix(in srgb,var(--text-muted) 40%,transparent) transparent}
      @media(max-width:960px){
        html:not([data-static]) .diagram-container>svg{min-width:0!important;width:100%!important}
        html:not([data-present]) body{padding:12px}
        .toolbar{margin-bottom:8px!important}
        .header{margin-bottom:12px!important}
      }
      html[data-static] .toolbar,html[data-static] .diagram-nav,html[data-static] .parent-back-bar{display:none!important}
      html[data-static] .diagram-container{overflow:auto!important}
      html[data-static] .diagram-container>svg{height:auto!important}
      #sailpad-static{display:flex;align-items:center;gap:8px;color:var(--text-muted);font:13px system-ui;margin:8px 0}
      #sailpad-static button{color:inherit;background:none;border:1px solid currentColor;border-radius:6px;padding:3px 9px;cursor:pointer}
    `
    document.head.append(style)
    const svg=document.querySelector('.diagram-container>svg')
    const api=window.Archify
    if(!api?.view){
      document.documentElement.dataset.static=''
      const bar=document.createElement('div')
      bar.id='sailpad-static'
      bar.textContent='静态预览'
      svg?.parentElement.before(bar)
      let scale=100
      for(const [label,step] of [['−',-25],['适应宽度',0],['+',25]]){
        const button=document.createElement('button')
        button.textContent=label
        button.onclick=()=>{
          scale=step?Math.max(50,Math.min(400,scale+step)):100
          svg.style.setProperty('min-width',scale+'%','important')
        }
        bar.append(button)
      }
    }
    let theme
    function applyTheme(){
      if(!theme||document.documentElement.dataset.theme===theme)return
      if(api?.theme)api.theme.toggle()
      else document.documentElement.dataset.theme=theme
    }
    // WebView can report a scheme change while moving focus between frames.
    // Reapply the host choice after the viewer's system preference listener.
    matchMedia('(prefers-color-scheme: light)').addEventListener('change',()=>requestAnimationFrame(applyTheme))
    window.addEventListener('message',e=>{
      if(e.source!==parent||e.data?.type!=='sailpad-view')return
      const {node}=e.data
      theme=e.data.theme
      applyTheme()
      send('sailpad-applied')
      if(!node)return
      const el=svg?.querySelector('[data-node-id="'+CSS.escape(node)+'"]')
      if(!el)return
      if(api?.focus){
        api.focus.set(node,{toggle:false})
        api.view.reveal([node],{includeNeighbors:true,reason:'focus'})
      }else el.scrollIntoView({block:'center',inline:'center'})
    })
  })
})()
