import ts from '../frontend/node_modules/typescript/lib/typescript.js'
import {readdirSync,readFileSync,writeFileSync} from 'node:fs'
import {resolve,dirname,relative} from 'node:path'
import {fileURLToPath} from 'node:url'
const root=resolve(dirname(fileURLToPath(import.meta.url)),'..'),src=resolve(root,'frontend/src'),component=resolve(src,'components/DateInput')
function walk(path){return readdirSync(path,{withFileTypes:true}).flatMap(e=>e.isDirectory()?walk(resolve(path,e.name)):[resolve(path,e.name)])}
for(const file of walk(src).filter(f=>f.endsWith('.tsx'))){
 const source=readFileSync(file,'utf8'),tree=ts.createSourceFile(file,source,ts.ScriptTarget.Latest,true,ts.ScriptKind.TSX),edits=[]
 function visit(node){
  if((ts.isJsxSelfClosingElement(node)||ts.isJsxOpeningElement(node))&&node.tagName.getText(tree)==='input'){
   const attrs=node.attributes.properties,type=attrs.find(p=>ts.isJsxAttribute(p)&&p.name.getText(tree)==='type')
   if(type?.initializer&&ts.isStringLiteral(type.initializer)&&['date','datetime-local'].includes(type.initializer.text)){
    edits.push({start:node.tagName.getStart(tree),end:node.tagName.getEnd(),text:'DateInput'})
    for(const attr of attrs){if(!ts.isJsxAttribute(attr))continue;const name=attr.name.getText(tree);if(!['onChange','onBlur'].includes(name))continue
     let text=attr.getText(tree),expr=attr.initializer?.expression
     if(expr&&ts.isArrowFunction(expr)){const param=expr.parameters[0]?.name.getText(tree);if(param){text=text.replaceAll(`${param}.target.value`,'nextValue').replaceAll(`${param}.currentTarget.value`,'nextValue').replace(new RegExp(`\\(${param}\\)\\s*=>`),'(nextValue) =>')}}
     text=text.replace(name,name==='onChange'?'onValueChange':'onCommit');edits.push({start:attr.getStart(tree),end:attr.getEnd(),text})
    }
   }
  }
  ts.forEachChild(node,visit)
 }
 visit(tree)
 if(edits.length){let output=source;for(const e of edits.sort((a,b)=>b.start-a.start))output=output.slice(0,e.start)+e.text+output.slice(e.end);let path=relative(dirname(file),component).replaceAll('\\','/');if(!path.startsWith('.'))path='./'+path;writeFileSync(file,`import { DateInput } from '${path}'\n`+output);console.log(relative(root,file))}
}
