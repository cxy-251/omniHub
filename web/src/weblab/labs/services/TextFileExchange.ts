export interface TextFilePort {readonly available:boolean;save(name:string,text:string):void;open():Promise<string|null>}
/** File transport only. Feature codecs still validate version, scope, fields and capacity before applying. */
export const textFileExchange:TextFilePort={
    get available(){return typeof document!=='undefined'&&typeof Blob!=='undefined'&&typeof URL.createObjectURL==='function';},
    save(name,text){
        if(!this.available)throw new Error('当前平台未提供文件导出接口');
        const blob=new Blob([text],{type:'application/json;charset=utf-8'});if(blob.size>2097152)throw new Error('导出文件超过 2 MiB 限制');
        const url=URL.createObjectURL(blob),link=document.createElement('a');
        link.href=url;link.download=(name.replace(/[<>:"/\\|?*\u0000-\u001f]/g,'_').slice(0,80)||'cocoslab-work')+'.json';
        link.style.display='none';document.body.appendChild(link);
        try{link.click();}finally{link.remove();setTimeout(()=>URL.revokeObjectURL(url),1000);}
    },
    open(){
        if(!this.available)return Promise.reject(new Error('当前平台未提供文件选择接口'));
        return new Promise<string|null>((resolve,reject)=>{
            const input=document.createElement('input');input.type='file';input.accept='.json,application/json';input.style.display='none';document.body.appendChild(input);
            let settled=false;const finish=(text:string|null,error?:Error)=>{if(settled)return;settled=true;input.remove();error?reject(error):resolve(text);};
            input.addEventListener('cancel',()=>finish(null),{once:true});
            input.onchange=()=>{const file=input.files?.[0];if(!file){finish(null);return;}if(file.size>2097152){finish(null,new Error('文件超过 2 MiB 限制'));return;}
                void file.text().then(text=>finish(text),()=>finish(null,new Error('无法读取文件')));};
            try{input.click();}catch{finish(null,new Error('无法打开文件选择器'));}
        });
    },
};
