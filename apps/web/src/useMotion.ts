import { useEffect } from 'react';
export function useMotion(page: string) {
 useEffect(() => {
  if (matchMedia('(prefers-reduced-motion: reduce)').matches) return;
  let stopped=false, cleanup:()=>void=()=>{};
  void Promise.all([import('gsap'),import('lenis')]).then(([{gsap},{default:Lenis}])=>{
   if(stopped)return;
   const lenis=new Lenis({lerp:.09});const reset=()=>lenis.scrollTo(0,{immediate:true});document.addEventListener("ww:navigate",reset);let frame=0;
   const tick=(t:number)=>{lenis.raf(t);frame=requestAnimationFrame(tick);};frame=requestAnimationFrame(tick);
   const ctx=gsap.context(()=>{
    gsap.from('.hero h1',{y:28,filter:'blur(8px)',opacity:0,duration:1.1,ease:'expo.out'});
    gsap.from('.hero .intro,.hero .chips-stack,.hero .quote-log,.hero .actions',{y:14,opacity:0,duration:.9,stagger:.08,delay:.15,ease:'power3.out'});
   });
   const removers:Array<()=>void>=[];
   for(const element of document.querySelectorAll<HTMLElement>('.hero .primary')){
    const x=gsap.quickTo(element,'x',{duration:.5,ease:'power3.out'}),y=gsap.quickTo(element,'y',{duration:.5,ease:'power3.out'});
    const move=(e:PointerEvent)=>{if(e.pointerType!=='mouse')return;const r=element.getBoundingClientRect();x((e.clientX-r.left-r.width/2)*.22);y((e.clientY-r.top-r.height/2)*.32);};
    const leave=()=>{x(0);y(0);};element.addEventListener('pointermove',move);element.addEventListener('pointerleave',leave);removers.push(()=>{element.removeEventListener('pointermove',move);element.removeEventListener('pointerleave',leave);gsap.killTweensOf(element);});
   }
   cleanup=()=>{cancelAnimationFrame(frame);document.removeEventListener("ww:navigate",reset);lenis.destroy();ctx.revert();removers.forEach(f=>f());};
  });
  return ()=>{stopped=true;cleanup();};
 },[page]);
}
