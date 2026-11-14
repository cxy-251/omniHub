import {clonePlainData} from './PlainData';
export interface Float64Payload {readonly encoding:'f64le-base64-v1';readonly length:number;readonly data:string}
const alphabet='ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/',lookup=new Uint8Array(128);lookup.fill(255);for(let i=0;i<alphabet.length;i++)lookup[alphabet.charCodeAt(i)]=i;
function limit(maximum:number):void{if(!Number.isInteger(maximum)||maximum<0||maximum>250000)throw new Error('Invalid float payload budget');}
/** Lossless, explicitly little-endian plain data. No DOM/btoa, platform endian assumption or decimal truncation. */
export function encodeFloat64(values:ArrayLike<number>,maximum=100000):Float64Payload{
    limit(maximum);if(!Number.isInteger(values.length)||values.length<0||values.length>maximum)throw new Error('Float payload exceeds capacity');
    const bytes=new Uint8Array(values.length*8),view=new DataView(bytes.buffer);for(let i=0;i<values.length;i++){const value=values[i];if(!Number.isFinite(value))throw new Error('Float payload contains a non-finite value');view.setFloat64(i*8,value,true);}
    const chunks:string[]=[];let chunk='';for(let i=0;i<bytes.length;i+=3){const a=bytes[i],b=bytes[i+1]??0,c=bytes[i+2]??0;chunk+=alphabet[a>>>2]+alphabet[((a&3)<<4)|(b>>>4)]+(i+1<bytes.length?alphabet[((b&15)<<2)|(c>>>6)]:'=')+(i+2<bytes.length?alphabet[c&63]:'=');if(chunk.length>=16384){chunks.push(chunk);chunk='';}}chunks.push(chunk);
    return{encoding:'f64le-base64-v1',length:values.length,data:chunks.join('')};
}
export function decodeFloat64(raw:unknown,maximum=100000,expectedLength?:number):Float64Array{
    limit(maximum);const q=clonePlainData(raw,{characters:maximum*11+1024,nodes:16,depth:3}) as Float64Payload;
    if(!q||q.encoding!=='f64le-base64-v1'||!Number.isInteger(q.length)||q.length<0||q.length>maximum||expectedLength!==undefined&&q.length!==expectedLength||typeof q.data!=='string'||q.data.length!==4*Math.ceil(q.length*8/3)||Object.keys(q).sort().join(',')!=='data,encoding,length')throw new Error('Invalid float payload header or length');
    const bytes=new Uint8Array(q.length*8);let offset=0;const value=(code:number):number=>code<128?lookup[code]:255;
    for(let i=0;i<q.data.length;i+=4){const a=value(q.data.charCodeAt(i)),b=value(q.data.charCodeAt(i+1)),padC=q.data[i+2]==='=',padD=q.data[i+3]==='=',c=padC?0:value(q.data.charCodeAt(i+2)),d=padD?0:value(q.data.charCodeAt(i+3));
        if(a>63||b>63||c>63||d>63||(padC||padD)&&i!==q.data.length-4||padC&&(!padD||(b&15)!==0)||padD&&!padC&&(c&3)!==0)throw new Error('Invalid or noncanonical float payload encoding');
        bytes[offset++]=(a<<2)|(b>>>4);if(!padC)bytes[offset++]=((b&15)<<4)|(c>>>2);if(!padD)bytes[offset++]=((c&3)<<6)|d;
    }
    if(offset!==bytes.length)throw new Error('Truncated float payload');const view=new DataView(bytes.buffer),values=new Float64Array(q.length);for(let i=0;i<values.length;i++){const value=view.getFloat64(i*8,true);if(!Number.isFinite(value))throw new Error('Float payload contains a non-finite value');values[i]=value;}return values;
}
