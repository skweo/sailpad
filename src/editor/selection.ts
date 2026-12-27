export type SelectionRect={left:number;right:number;top:number;bottom:number}
export type SelectionRow={id:string;rect:SelectionRect}

export function intersectingBlockIds(rows:SelectionRow[],area:SelectionRect){
  return rows.filter(({rect})=>rect.bottom>area.top&&rect.top<area.bottom&&rect.right>area.left&&rect.left<area.right).map(({id})=>id)
}

export function caretCoords(rect:SelectionRect,x:number,y:number){
  // List text may occupy only part of the row. Keep the hit test on the
  // clicked visual line, even when the pointer is in the surrounding padding.
  const inside=(v:number,min:number,max:number)=>max-min<2?(min+max)/2:Math.max(min+1,Math.min(max-1,v))
  return {left:inside(x,rect.left,rect.right),top:inside(y,rect.top,rect.bottom)}
}

export function shouldStartMarqueeFromEditor(textRects:SelectionRect[],x:number,y:number){
  // Text and empty paragraphs keep the editor's native selection behavior.
  return textRects.length>0&&!textRects.some(rect=>x>=rect.left&&x<=rect.right&&y>=rect.top&&y<=rect.bottom)
}
