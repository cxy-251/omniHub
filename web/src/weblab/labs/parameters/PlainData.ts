export interface DataLimits {readonly characters:number;readonly nodes:number;readonly depth:number}
export const dataLimits:DataLimits={characters:1048576,nodes:100000,depth:20};
/** Strict data boundary. Validate before serialization: JSON must not silently erase invalid state. */
export function clonePlainData<T>(value:T,limits:DataLimits=dataLimits):T{
    const seen=new Set<object>();let nodes=0;
    const visit=(v:unknown,depth:number):void=>{
        if(++nodes>limits.nodes||depth>limits.depth)throw new Error('数据结构超过容量限制');
        if(v===null||typeof v==='boolean'||typeof v==='string')return;
        if(typeof v==='number'){if(!Number.isFinite(v))throw new Error('数据包含非有限数值');return;}
        if(typeof v!=='object')throw new Error('只接受普通 JSON 数据');
        const object=v as object,prototype=Object.getPrototypeOf(v);
        if(!Array.isArray(v)&&prototype!==null&&Object.getPrototypeOf(prototype)!==null)throw new Error('只接受普通 JSON 对象');
        if(Array.isArray(v)&&(Object.keys(v).length!==v.length||Object.keys(v).some(k=>!/^\d+$/.test(k))))throw new Error('数组不能包含空位或附加字段');
        if(seen.has(object))throw new Error('数据不能包含循环引用');seen.add(object);
        for(const key of Object.keys(v!)){
            if(key==='__proto__'||key==='prototype'||key==='constructor')throw new Error('数据包含保留字段');
            const d=Object.getOwnPropertyDescriptor(v,key)!;if(!('value'in d))throw new Error('数据不能包含访问器');visit(d.value,depth+1);
        }
        if(Object.getOwnPropertySymbols(v).length)throw new Error('数据不能包含符号字段');
        seen.delete(object);
    };
    visit(value,0);const text=JSON.stringify(value);if(text.length>limits.characters)throw new Error('数据超过容量限制');
    return JSON.parse(text) as T;
}
export function parsePlainData(text:string,limits:DataLimits=dataLimits):unknown{
    if(typeof text!=='string'||text.length>limits.characters)throw new Error('导入文件超过容量限制');
    let value:unknown;try{value=JSON.parse(text);}catch{throw new Error('导入内容不是有效 JSON');}return clonePlainData(value,limits);
}
/** Stable cache identity includes feature version, conditions and seed, never native objects. */
export function dataFingerprint(value:unknown,limits:DataLimits=dataLimits):string{
    const data=clonePlainData(value,limits),canonical=(v:unknown):string=>v&&typeof v==='object'?
        Array.isArray(v)?`[${v.map(canonical).join(',')}]`:`{${Object.keys(v).sort().map(k=>`${JSON.stringify(k)}:${canonical((v as Record<string,unknown>)[k])}`).join(',')}}`:JSON.stringify(v);
    return canonical(data);
}
