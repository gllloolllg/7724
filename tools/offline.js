import {build} from "esbuild";
import fs from "node:fs";
const read=(path)=>fs.readFileSync(path,"utf8");
const result=await build({
 entryPoints:["src/game.js"],bundle:true,minify:true,charset:"utf8",write:false,format:"iife",legalComments:"inline",
 plugins:[{name:"standalone",setup(b){
 b.onLoad({filter:/transport\.js$/},args=>({contents:read(args.path).replace(/const config =[\s\S]*?const day =/,"const config={}; const test=false; export const online=false; const day =")}));
 b.onLoad({filter:/pwa\.js$/},()=>({contents:"export function phaseChanged(){}"}));
 }}]
});
const html=read("docs/index.html").replace(/<link rel="manifest"[^>]*>/,"")
.replaceAll(/\.\/((?:icon-\d+\.png|logo\.svg))/g,(_,name)=>"data:image/"+(name.endsWith("svg")?"svg+xml":"png")+";base64,"+fs.readFileSync("docs/"+name).toString("base64"))
.replace(/<link rel="stylesheet"[^>]*>/,()=>"<style>"+read("docs/style.css")+"</style>")
.replace(/<script type="module".*?<\/script>/,()=>"<script>"+result.outputFiles[0].text.replaceAll(/<\/script/gi,"<\\/script")+"</script>")
.replace(/<\/body>\s*<\/html>\s*$/,()=>"<!--\n"+read("data/UNICODE-LICENSE.txt").replaceAll("--","—")+"\n--></body></html>");
fs.writeFileSync(process.argv[2]||"nanafushi.html",html);
