import { expect,test,type Page } from '@playwright/test';

async function load(page:Page,id='huangjuewan'){
  await page.goto('/?test=1');await page.evaluate(()=>{(window as any).__journey.unlockAll();});
  await page.evaluate(id=>(window as any).__journey.load(id),id);
  await page.getByRole('button',{name:/出发，慢慢走/}).click();
  await expect(page.locator('canvas')).toHaveAttribute('data-camera','follow');
}
const camera=(page:Page)=>page.evaluate(()=>(window as any).__journey.camera());
async function samples(page:Page,action:string){
  return page.evaluate(async action=>{
    const api=(window as any).__journey,result:any[]=[api.camera()];
    (document.querySelector('[data-action="'+action+'"]') as HTMLButtonElement).click();
    const start=performance.now();
    do{await new Promise(requestAnimationFrame);result.push(api.camera());}while(performance.now()-start<5000&&result.at(-1).transitioning);
    return result;
  },action);
}
test('overview, return and recenter animate from the rendered camera on all landmarks without entering solids',async({page})=>{
  test.setTimeout(120_000);
  const errors:string[]=[];page.on('pageerror',e=>errors.push(e.message));
  for(const id of['liziba','crown-escalator','yangtze-cableway','huangjuewan']){
    await load(page,id);
    for(const action of['overview','overview','recenter']){
      if(action==='recenter'){
        const box=(await page.locator('canvas').boundingBox())!;
        await page.mouse.move(box.x+250,box.y+320);await page.mouse.down();
        await page.mouse.move(box.x+650,box.y+340,{steps:10});await page.mouse.up();await page.waitForTimeout(300);
      }
      const frames=await samples(page,action),first=frames[0],last=frames.at(-1);
      expect(frames.length,id+' '+action).toBeGreaterThan(3);
      expect(frames.some(f=>f.transitioning)).toBe(true);expect(last.transitioning,id+' '+action).toBe(false);
      expect(frames.flatMap(f=>f.inside),id+' '+action+' collision').toEqual([]);
      const total=Math.hypot(...last.position.map((v:number,i:number)=>v-first.position[i]));
      expect(total,id+' '+action+' displacement').toBeGreaterThan(.1);
      const firstStep=Math.hypot(...frames[1].position.map((v:number,i:number)=>v-first.position[i]));
      expect(firstStep).toBeLessThan(total*.5);
    }
  }
  expect(errors).toEqual([]);
});
test('all five road levels retain opaque double-sided tinted borders during orbit and cutaway',async({page})=>{
  await load(page);
  for(const [surface,position]of[
    ['junction-a',[-8,0,8]],['junction-e',[12,5,0]],['junction-h',[0,10,-8]],['junction-k',[-12,15,0]],['junction-n',[0,20,0]],
  ] as [string,number[]][]){
    await page.evaluate(({surface,position})=>(window as any).__journey.place(surface,position,70),{surface,position});
    const box=(await page.locator('canvas').boundingBox())!;
    for(const dx of[600,-600]){
      await page.mouse.move(box.x+200,box.y+300);await page.mouse.down();await page.mouse.move(box.x+200+dx,box.y+200,{steps:8});await page.mouse.up();
      await page.getByRole('button',{name:'切换剖面视图',exact:true}).click();await page.waitForTimeout(80);
      const borders=await page.evaluate(()=>(window as any).__journey.boundaries());
      expect(borders.length).toBeGreaterThan(0);
      for(const border of borders){expect(border.side).toBe(2);expect(border.opacity).toBe(1);expect(border.depthWrite).toBe(true);expect(border.depthTest).toBe(true);}
      expect(Math.max(...borders.map((b:any)=>b.tints))).toBeGreaterThan(5);
    }
  }
});
test('rapid camera requests, drag takeover, retry and reduced motion finish without a stuck transition',async({page})=>{
  await load(page);
  await page.keyboard.press('KeyV');await page.waitForTimeout(100);await page.keyboard.press('KeyR');await page.waitForTimeout(80);
  const box=(await page.locator('canvas').boundingBox())!;
  await page.mouse.move(box.x+300,box.y+300);await page.mouse.down();await page.mouse.move(box.x+400,box.y+320,{steps:6});await page.mouse.up();
  await expect.poll(async()=>(await camera(page)).transitioning).toBe(false);
  expect((await camera(page)).inside).toEqual([]);
  await page.keyboard.press('KeyV');await page.keyboard.press('Escape');await page.getByRole('button',{name:'重新开始本关',exact:true}).click();
  await expect.poll(async()=>(await camera(page)).transitioning).toBe(false);expect((await camera(page)).inside).toEqual([]);
  await page.getByRole('button',{name:'设置',exact:true}).click();await page.getByLabel('减少动态效果',{exact:true}).check();
  await page.getByRole('button',{name:'保存并返回'}).click();
  await page.keyboard.press('KeyV');expect((await camera(page)).transitioning).toBe(false);
});
