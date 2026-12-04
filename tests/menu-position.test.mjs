import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import test from 'node:test';
import vm from 'node:vm';
import ts from 'typescript';

const {outputText}=ts.transpileModule(readFileSync(new URL('../apps/web/src/components/menu-position.ts',import.meta.url),'utf8'),{
  compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022},
});
function fixture({coordinate=false}={}) {
  class Element {
    constructor(parentElement, rect={left:200,top:80,width:40,height:40}) {this.parentElement=parentElement;this.rect=rect;this.isConnected=true;this.offsetWidth=184;this.offsetHeight=160;}
    contains(node) {for(;node;node=node.parentElement)if(node===this)return true;return false;}
    getBoundingClientRect() {return {...this.rect,right:this.rect.left+this.rect.width,bottom:this.rect.top+this.rect.height};}
  }
  const listeners=new Map(),frames=new Map(),positions=[],resizeObservers=[],intersectionObservers=[];
  let closed=0,frameId=0;
  const window={innerWidth:400,innerHeight:800,
    addEventListener(type,fn){listeners.set(type,fn);},removeEventListener(type,fn){if(listeners.get(type)===fn)listeners.delete(type);},
    requestAnimationFrame(fn){frames.set(++frameId,fn);return frameId;},cancelAnimationFrame(id){frames.delete(id);},
  };
  class ResizeObserver {constructor(callback){this.callback=callback;resizeObservers.push(this);}observe(){}disconnect(){this.disconnected=true;}}
  class IntersectionObserver {constructor(callback){this.callback=callback;intersectionObservers.push(this);}observe(){}disconnect(){this.disconnected=true;}}
  const document={},body=new Element(),scroller=new Element(body),anchor=new Element(scroller),menu=new Element(body),banner=new Element(body),menuContent=new Element(menu);
  const module={exports:{}};
  vm.runInNewContext(outputText,{module,exports:module.exports,window,document,Element,ResizeObserver,IntersectionObserver});
  const cleanup=module.exports.watchMenuPosition(menu,{anchor,position:coordinate?{left:220,top:120}:undefined,anchorHoverGuard:true,
    onPosition:(position,guard)=>positions.push({position,guard}),onClose:()=>closed++});
  const flush=()=>{for(const [id,fn] of [...frames]){frames.delete(id);fn();}};
  return {window,document,body,scroller,anchor,menu,banner,menuContent,positions,cleanup,frames,resizeObservers,intersectionObservers,flush,
    scroll(target){listeners.get('scroll')?.({target});flush();},resize(){listeners.get('resize')?.();flush();},get closed(){return closed;}};
}

test('banner rotation and scrolling inside a menu neither dismiss nor reposition it',()=>{
  for(const coordinate of [false,true]) {
    const f=fixture({coordinate});f.scroll(f.banner);f.scroll(f.menuContent);f.scroll(f.menu);
    assert.equal(f.closed,0);assert.equal(f.positions.length,1);f.cleanup();
  }
});
test('related scrolling follows a moving button and keeps sticky buttons open',()=>{
  const f=fixture();f.anchor.rect.top=120;f.scroll(f.scroller);
  assert.equal(f.positions.at(-1).position.top,168);assert.equal(f.positions.at(-1).guard.top,120);
  const previous=f.positions.at(-1).position.top;f.scroll(f.document);
  assert.equal(f.positions.at(-1).position.top,previous);assert.equal(f.closed,0);f.cleanup();
});
test('coordinate menus close only when their source content scrolls',()=>{
  for(const target of ['scroller','document']) {
    const f=fixture({coordinate:true});f.scroll(f.banner);assert.equal(f.closed,0);
    f.scroll(f[target]);assert.equal(f.closed,1);f.scroll(f[target]);assert.equal(f.closed,1);f.cleanup();
  }
});
test('viewport and content resizing reclamp menus instead of dismissing them',()=>{
  for(const coordinate of [false,true]) {
    const f=fixture({coordinate});f.window.innerWidth=300;f.anchor.rect.left=260;f.resize();
    assert.equal(f.positions.at(-1).position.left,104);assert.equal(f.closed,0);
    f.menu.offsetHeight=760;f.resizeObservers[0].callback();f.flush();
    assert.equal(f.positions.at(-1).position.top,28);assert.equal(f.closed,0);f.cleanup();
  }
});
test('menus dismiss when their source is removed, outside the viewport or clipped by an ancestor',()=>{
  for(const change of [f=>{f.anchor.isConnected=false;},f=>{f.anchor.rect.top=900;}]) {
    const f=fixture();change(f);f.resize();assert.equal(f.closed,1);f.cleanup();
  }
  const f=fixture();f.intersectionObservers[0].callback([{isIntersecting:false}]);assert.equal(f.closed,1);f.cleanup();
});
test('cleanup cancels queued positioning and disconnects observers and event listeners',()=>{
  const f=fixture();f.resizeObservers[0].callback();assert.equal(f.frames.size,1);
  f.cleanup();f.flush();f.scroll(f.document);f.resize();f.intersectionObservers[0].callback([{isIntersecting:false}]);
  assert.equal(f.frames.size,0);assert.equal(f.positions.length,1);assert.equal(f.closed,0);
  assert.equal(f.resizeObservers[0].disconnected,true);assert.equal(f.intersectionObservers[0].disconnected,true);
});
