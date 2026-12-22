// Finds each place in parsed code that can leave the page, load an address or send data, with the function around it and the address in its text.
import { ts } from './source.mjs';

const K=ts.SyntaxKind,words=s=>new Set(s.split(' '));
const SELF=words('window self globalThis frames top parent opener'),HOSTS=words('document navigator location history navigation');
const LOOKS={location:words('href origin pathname search hash host hostname protocol'),history:words('state length scrollRestoration pushState replaceState'),
  navigator:words('userAgent connection maxTouchPoints hardwareConcurrency deviceMemory language languages platform gpu onLine')};
const GLOBALS=words('open fetch postMessage importScripts eval Function Image Audio XMLHttpRequest WebSocket EventSource WebTransport RTCPeerConnection Worker SharedWorker Request BroadcastChannel navigation');
const DOCUMENT=words('write writeln open execCommand cookie domain parseHTMLUnsafe');
const MEMBERS=words('submit requestSubmit click dispatchEvent postMessage sendBeacon navigate createObjectURL insertAdjacentHTML setHTMLUnsafe createContextualFragment parseFromString defaultView contentWindow contentDocument createAttribute setNamedItem getAttributeNode');
const FIELDS=words('href src srcset action formAction ping srcdoc download poster innerHTML outerHTML httpEquiv location host hostname port protocol');
const ATTRIBUTES=words('href src srcset action formaction ping srcdoc download poster http-equiv xlink:href');
const TAGS=words('form iframe frame object embed portal webview meta base link script');
const FUNCTIONS=new Set([K.FunctionDeclaration,K.FunctionExpression,K.ArrowFunction,K.MethodDeclaration,K.Constructor,K.GetAccessor,K.SetAccessor]);
const SCOPES=new Set([...FUNCTIONS,K.Block,K.SourceFile,K.ForStatement,K.ForOfStatement,K.ForInStatement,K.CatchClause,K.CaseBlock,K.ModuleBlock,K.ClassExpression]);

const holder=node=>{
  for(let n=node.parent;n;n=n.parent){
    if(!ts.isFunctionLike(n))continue;
    const p=n.parent,name=n.name?.getText()??(p&&(ts.isVariableDeclaration(p)||ts.isPropertyAssignment(p))?p.name.getText():p&&ts.isCallExpression(p)?p.expression.getText()+'()':null);
    if(name)return name;
  }
  return 'module';
};
const outer=(n,kinds)=>{for(let p=n.parent;p;p=p.parent)if(kinds.has(p.kind))return p;return null;};
function scopes(file){
  const names=new Map(),put=(scope,name)=>{if(!names.has(scope))names.set(scope,new Set());names.get(scope).add(name);};
  const bind=(n,scope)=>{if(ts.isIdentifier(n))put(scope,n.text);else for(const e of n.elements??[])if(e.name)bind(e.name,scope);};
  const visit=n=>{
    if(ts.isParameter(n))bind(n.name,n.parent);
    else if(ts.isVariableDeclaration(n))bind(n.name,ts.isVariableDeclarationList(n.parent)&&!(n.parent.flags&ts.NodeFlags.BlockScoped)?outer(n,new Set([...FUNCTIONS,K.SourceFile])):outer(n,SCOPES));
    else if((ts.isFunctionDeclaration(n)||ts.isClassDeclaration(n))&&n.name)put(outer(n,SCOPES),n.name.text);
    else if((ts.isFunctionExpression(n)||ts.isClassExpression(n))&&n.name)put(n,n.name.text);
    else if((ts.isImportSpecifier(n)||ts.isImportClause(n)||ts.isNamespaceImport(n))&&n.name)put(file,n.name.text);
    ts.forEachChild(n,visit);
  };
  visit(file);
  return id=>{for(let p=id;p;p=p.parent)if(names.get(p)?.has(id.text))return false;return true;};
}
const bare=n=>{while(n&&(ts.isParenthesizedExpression(n)||ts.isAsExpression(n)||ts.isNonNullExpression(n)||ts.isSatisfiesExpression(n)))n=n.expression;return n;};
const around=n=>{while(n.parent&&bare(n.parent)!==n.parent&&bare(n.parent)===bare(n))n=n.parent;return n;};
const key=n=>ts.isPropertyAccessExpression(n)?n.name.text:ts.isStringLiteralLike(n.argumentExpression)?n.argumentExpression.text:'*';
const isAccess=n=>ts.isPropertyAccessExpression(n)||ts.isElementAccessExpression(n);
const isValue=n=>{
  const p=n.parent;
  return !(isAccess(p)&&p.name===n||(ts.isPropertyAssignment(p)||ts.isMethodDeclaration(p)||ts.isMethodSignature(p)||ts.isPropertySignature(p)||ts.isPropertyDeclaration(p)||ts.isJsxAttribute(p)||ts.isLabeledStatement(p)||ts.isBreakOrContinueStatement(p))&&(p.name??p.label)===n||
    ts.isBindingElement(p)&&p.propertyName===n||ts.isImportSpecifier(p)||ts.isExportSpecifier(p)||ts.isJsxOpeningLikeElement(p)||ts.isJsxClosingElement(p));
};

export function exitsOf(path,file){
  const free=scopes(file),found=[],text=n=>n?.getText().replace(/\s+/g,' ');
  const add=(node,what,address,writes=false)=>{found.push({path,what,holder:holder(node),args:node.arguments,address:text(address)??'',writes});};
  function rooted(id){
    let chain=[id.text],n=around(id);
    for(;;){
      if(SELF.has(chain[0])&&chain.length>1||chain.length>1&&chain[0]==='document'&&['location','defaultView'].includes(chain[1])){chain=chain.slice(1);if(chain[0]==='defaultView')chain=['window'];continue;}
      if(chain.length>1&&!SELF.has(chain[0]))break;
      if(!isAccess(n.parent)||bare(n.parent.expression)!==bare(n))break;
      chain.push(key(n.parent));n=around(n.parent);
    }
    const p=n.parent,called=(ts.isCallExpression(p)||ts.isNewExpression(p))&&p.expression===n,written=ts.isBinaryExpression(p)&&p.left===n&&p.operatorToken.kind>=K.FirstAssignment&&p.operatorToken.kind<=K.LastAssignment;
    return {name:chain[0],member:chain[1],node:called?p:n,called,written:written?p.right:undefined,tested:ts.isTypeOfExpression(p)};
  }
  const visit=n=>{
    if(ts.isTypeNode(n)||ts.isInterfaceDeclaration(n)||ts.isTypeAliasDeclaration(n))return;
    if(ts.isIdentifier(n)&&isValue(n)&&(SELF.has(n.text)||HOSTS.has(n.text)||GLOBALS.has(n.text))&&free(n)){
      const {name,member,node,called,written,tested}=rooted(n),what=member===undefined?name:name+'.'+member,first=called?node.arguments?.[0]:undefined;
      if(tested){ts.forEachChild(n,visit);return;}
      if(written!==undefined&&(name==='location'||GLOBALS.has(name)||name==='document'&&DOCUMENT.has(member)))add(node,what+' =',written);
      else if(name==='*'||member==='*')add(node,(name==='*'?'window':name)+' computed',first);
      else if(GLOBALS.has(name)||name==='document'&&DOCUMENT.has(member)||Object.hasOwn(LOOKS,name)&&(member===undefined||!LOOKS[name].has(member)))add(node,what,first,name==='Image');
      else if(SELF.has(name)&&member===undefined)add(node,'window as a value',ts.isCallExpression(node.parent)?node.parent:undefined);
    }
    if(isAccess(n)&&(MEMBERS.has(key(n))&&!(ts.isIdentifier(bare(n.expression))&&GLOBALS.has(key(n))&&SELF.has(bare(n.expression).text)))){
      const at=around(n),call=ts.isCallExpression(at.parent)&&at.parent.expression===at;
      add(call?at.parent:n,text(n),call?at.parent.arguments[0]:undefined);
    }
    if(isAccess(n)&&ts.isCallExpression(n.parent)&&n.parent.expression===n&&key(n)==='open'&&n.parent.arguments.length&&!(ts.isIdentifier(bare(n.expression))&&[...SELF,'document'].includes(bare(n.expression).text)))add(n.parent,'.open()',n.parent.arguments[0]);
    if(isAccess(n)&&ATTRIBUTES.has(key(n))&&isAccess(bare(n.expression))&&key(bare(n.expression))==='attributes')add(n,'attribute',n,true);
    if((ts.isStringLiteralLike(n)||ts.isTemplateHead(n)||ts.isTemplateMiddleOrTemplateTail(n))&&/(?:\burl|image-set)\(|@import/i.test(n.text))add(n,'address in a style',ts.isTemplateHead(n)?n.parent:n,true);
    if(ts.isCallExpression(n)&&/^(?:window\.|self\.|globalThis\.)?set(?:Timeout|Interval)$/.test(n.expression.getText())&&n.arguments[0]&&(ts.isStringLiteralLike(bare(n.arguments[0]))||ts.isTemplateExpression(bare(n.arguments[0]))||ts.isBinaryExpression(bare(n.arguments[0]))))add(n,'code in a text',n.arguments[0]);
    if(ts.isBinaryExpression(n)&&n.operatorToken.kind>=K.FirstAssignment&&n.operatorToken.kind<=K.LastAssignment){
      const left=bare(n.left);
      if(isAccess(left)&&FIELDS.has(key(left))&&!(ts.isIdentifier(bare(left.expression))&&(SELF.has(bare(left.expression).text)||HOSTS.has(bare(left.expression).text))))add(n,'.'+key(left)+' =',n.right,true);
    }
    if(ts.isCallExpression(n)){
      const f=bare(n.expression),a=n.arguments;
      if(f.kind===K.ImportKeyword&&!(a[0]&&ts.isStringLiteralLike(a[0])&&/^\.\.?\//.test(a[0].text)))add(n,'import()',a[0]);
      if(isAccess(f)&&key(f)==='assign'&&f.expression.getText()==='Object')for(const o of a.slice(1)){
        if(!o.properties&&/createElement|new Image/.test(a[0].getText()))add(n,'fields of a new element',o,true);
        for(const p of o.properties??[])if(p.name&&FIELDS.has(p.name.text??p.name.getText()))add(n,'.'+(p.name.text??p.name.getText())+' =',p.initializer??p.name,true);
      }
      if(isAccess(f)&&/^createElement(NS)?$/.test(key(f))){const t=a[key(f)==='createElementNS'?1:0];if(!t||!ts.isStringLiteralLike(t)||TAGS.has(t.text))add(n,'element',t,true);}
      if(isAccess(f)&&/^setAttribute(NS|Node)?$/.test(key(f))){const t=a[key(f)==='setAttributeNS'?1:0];if(!t||!ts.isStringLiteralLike(t)||ATTRIBUTES.has(t.text.toLowerCase()))add(n,'attribute',t,true);}
    }
    if(ts.isJsxOpeningLikeElement(n)&&(TAGS.has(n.tagName.getText())||n.tagName.getText()==='Dynamic'))add(n,'<'+n.tagName.getText()+'>',n.attributes.properties.find(p=>p.name?.getText()==='component')?.initializer,true);
    if(ts.isJsxAttribute(n)&&/^(?:[a-z]|Dynamic$)/.test(n.parent.parent.tagName.getText())&&/^(?:href|src|srcset|poster|action|formaction|ping|srcdoc|download|http-equiv|innerHTML|xlink:href)$/i.test(n.name.getText()))add(n,'<'+n.parent.parent.tagName.getText()+'> '+n.name.getText(),ts.isJsxExpression(n.initializer??n)?n.initializer.expression:n.initializer,true);
    if(ts.isJsxSpreadAttribute(n)&&/^(?:[a-z]|Dynamic$)/.test(n.parent.parent.tagName.getText()))add(n,'<'+n.parent.parent.tagName.getText()+'> {...}',n.expression,true);
    ts.forEachChild(n,visit);
  };
  visit(file);
  return found;
}
export function uses(rows,name){
  const found=[];
  for(const [path,,file] of rows){
    const visit=n=>{
      if(ts.isIdentifier(n)&&n.text===name){
        const p=n.parent,called=ts.isCallExpression(p)&&p.expression===n||(ts.isPropertyAccessExpression(p)&&p.name===n&&ts.isCallExpression(p.parent)&&p.parent.expression===p);
        const defined=(ts.isPropertyAssignment(p)||ts.isMethodDeclaration(p)||ts.isFunctionDeclaration(p)||ts.isMethodSignature(p)||ts.isPropertySignature(p)||ts.isImportSpecifier(p)||ts.isVariableDeclaration(p)||ts.isParameter(p)||ts.isBindingElement(p))&&p.name===n;
        found.push([path,holder(n),called?'call':defined?'definition':'value',called&&ts.isPropertyAccessExpression(p)?p.getText():name]);
      }
      ts.forEachChild(n,visit);
    };
    visit(file);
  }
  return found;
}
export const sending=args=>{
  const o=args?.[1];
  if(!o)return 'plain';
  if(!ts.isObjectLiteralExpression(o))return 'given '+o.getText();
  return o.properties.some(p=>!p.name||['method','body','keepalive'].includes(p.name.getText()))?'sends':'plain';
};
