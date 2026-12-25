// A small document for reader replays: element, text and comment nodes in tree order, a TreeWalker that filters by
export const NodeFilter=Object.freeze({SHOW_ALL:0xFFFFFFFF,SHOW_ELEMENT:0x1,SHOW_TEXT:0x4,SHOW_COMMENT:0x80});
const ELEMENT=1,TEXT=3,COMMENT=8;

class Node{
  constructor(type){this.nodeType=type;this.parentNode=null;this.childNodes=[];}
  get firstChild(){return this.childNodes[0]??null;}
  get lastChild(){return this.childNodes.at(-1)??null;}
  get nextSibling(){
    const p=this.parentNode;
    return p?p.childNodes[p.childNodes.indexOf(this)+1]??null:null;
  }
  get previousSibling(){
    const p=this.parentNode;
    return p?p.childNodes[p.childNodes.indexOf(this)-1]??null:null;
  }
  appendChild(child){
    if(this.nodeType!==ELEMENT)throw new Error('HierarchyRequestError: only elements have children here');
    if(child.parentNode)child.parentNode.removeChild(child);
    child.parentNode=this;this.childNodes.push(child);
    return child;
  }
  removeChild(child){
    const i=this.childNodes.indexOf(child);
    if(i<0)throw new Error('NotFoundError: the node is not a child of this node');
    this.childNodes.splice(i,1);child.parentNode=null;
    return child;
  }
  normalize(){
    for(let i=0;i<this.childNodes.length;){
      const c=this.childNodes[i];
      if(c.nodeType!==TEXT){c.normalize();i++;continue;}
      if(c.data===''){this.removeChild(c);continue;}
      while(this.childNodes[i+1]?.nodeType===TEXT){
        const next=this.childNodes[i+1];
        c.data+=next.data;this.removeChild(next);
      }
      i++;
    }
  }
  get textContent(){
    return this.nodeType===TEXT?this.data:this.nodeType===COMMENT?'':this.childNodes.map(n=>n.textContent).join('');
  }
}
class Element extends Node{constructor(tag){super(ELEMENT);this.tagName=tag.toUpperCase();this.localName=tag;}}
class CharacterData extends Node{constructor(type,data){super(type);this.data=String(data);}}

export function createDocument(){
  return {
    createElement:tag=>new Element(tag),
    createTextNode:data=>new CharacterData(TEXT,data),
    createComment:data=>new CharacterData(COMMENT,data),
    createTreeWalker(root,whatToShow=NodeFilter.SHOW_ALL){
      const shown=n=>((whatToShow>>>(n.nodeType-1))&1)===1;
      const children=(w,first)=>{
        let node=first?w.currentNode.firstChild:w.currentNode.lastChild;
        while(node){
          if(shown(node)){w.currentNode=node;return node;}
          const child=first?node.firstChild:node.lastChild;
          if(child){node=child;continue;}
          while(node){
            const sibling=first?node.nextSibling:node.previousSibling;
            if(sibling){node=sibling;break;}
            const parent=node.parentNode;
            if(!parent||parent===w.root||parent===w.currentNode)return null;
            node=parent;
          }
        }
        return null;
      };
      const siblings=(w,next)=>{
        let node=w.currentNode;
        if(node===w.root)return null;
        for(;;){
          let sibling=next?node.nextSibling:node.previousSibling;
          while(sibling){
            node=sibling;
            if(shown(node)){w.currentNode=node;return node;}
            sibling=next?node.firstChild:node.lastChild;
            if(!sibling)sibling=next?node.nextSibling:node.previousSibling;
          }
          node=node.parentNode;
          if(!node||node===w.root)return null;
          if(shown(node))return null;
        }
      };
      return {root,whatToShow,currentNode:root,
        parentNode(){
          let node=this.currentNode;
          while(node&&node!==root){
            node=node.parentNode;
            if(node&&shown(node)){this.currentNode=node;return node;}
          }
          return null;
        },
        firstChild(){return children(this,true);},
        lastChild(){return children(this,false);},
        nextSibling(){return siblings(this,true);},
        previousSibling(){return siblings(this,false);},
        nextNode(){
          let node=this.currentNode;
          for(;;){
            while(node.childNodes.length){
              node=node.childNodes[0];
              if(shown(node)){this.currentNode=node;return node;}
            }
            let sibling=null;
            for(let temporary=node;temporary;temporary=temporary.parentNode){
              if(temporary===root)return null;
              sibling=temporary.nextSibling;
              if(sibling)break;
            }
            if(!sibling)return null;
            node=sibling;
            if(shown(node)){this.currentNode=node;return node;}
          }
        }};
    },
  };
}

export const nodesOf=node=>[node,...node.childNodes.flatMap(nodesOf)];
export const describe=node=>node.nodeType===TEXT?JSON.stringify(node.data):node.nodeType===COMMENT?'<!--'+node.data+'-->':
  '<'+node.localName+'>'+node.childNodes.map(describe).join('')+'</'+node.localName+'>';
export const kinds={ELEMENT,TEXT,COMMENT};
