// temporary: any check, in WebKit
const M=require('module'),load=M._load;
M._load=function(id,...a){const m=load.call(this,id,...a);if(id!=='playwright')return m;
 return {...m,webkit:m.webkit,chromium:{launch:(o={})=>m.webkit.launch({...o,args:[],executablePath:undefined})}}};
