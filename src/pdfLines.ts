import type {Box} from './pdf'

// PDF text runs can split a single word into several rectangles with slightly
// different baselines. Group by line first, then close only small horizontal gaps.
export function mergePdfLines(boxes:Box[]):Box[]{
  const sorted=[...boxes].sort((a,b)=>a[0]-b[0]||a[2]-b[2])
  const result:Box[]=[]
  for(let i=0;i<sorted.length;){
    const [page,,top,,height]=sorted[i]
    let end=i+1
    while(end<sorted.length){
      const [p,,y,,h]=sorted[end]
      if(p!==page||Math.abs(y-top)>height*.25||Math.abs(y+h-top-height)>height*.3)break
      end++
    }
    let run:Box|undefined
    for(const [,x,y,w,h] of sorted.slice(i,end).sort((a,b)=>a[1]-b[1])){
      if(!run||x>run[1]+run[3]+Math.min(height,h)*.35){
        run=[page,x,y,w,h]
        result.push(run)
      }else{
        const bottom=Math.max(run[2]+run[4],y+h)
        run[2]=Math.min(run[2],y)
        run[3]=Math.max(run[3],x+w-run[1])
        run[4]=bottom-run[2]
      }
    }
    i=end
  }
  return result
}
