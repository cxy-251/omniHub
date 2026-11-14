import type { ParameterController } from '../parameters/ParameterController';
import type { ParameterValues } from '../parameters/ParameterSchema';
import type { StorageService } from '../services/StorageService';
import type { StudioObject } from './ParametricStudioSpec';
import type { ExperimentScene } from '../animation/ExperimentScene';

const key=(object:StudioObject)=>`module:studio-object:${object.id}:v1`;
export function restoreStudioObject(storage:StorageService,object:StudioObject,parameters:ParameterController):number{
    const saved=storage.get<{time?:unknown;values?:ParameterValues}|null>(key(object),null);
    if(saved?.values&&typeof saved.values==='object')for(const name of object.keys){
        if(name in saved.values&&name in parameters.snapshot)parameters.set(name,saved.values[name]);
    }
    return typeof saved?.time==='number'&&Number.isFinite(saved.time)&&saved.time>=0?saved.time:0;
}
export function saveStudioObject(storage:StorageService,object:StudioObject,values:Readonly<ParameterValues>,time:number):void{
    const previous=storage.get<{values?:ParameterValues}|null>(key(object),null),merged:ParameterValues={};
    // A related view may not expose every authored object control. Retain only declared, plain scalar
    // conditions instead of erasing a manual probe just because the intervening view is an optical one.
    for(const name of object.keys){const value=name in values?values[name]:previous?.values?.[name];
        if(typeof value==='boolean'||typeof value==='string'&&value.length<=200||typeof value==='number'&&Number.isFinite(value))merged[name]=value;}
    storage.set(key(object),{time,values:merged});
}
export function studioObjectFrame(frame:ExperimentScene,object?:StudioObject):ExperimentScene{
    return object?.bounds?{...frame,bounds:[...object.bounds]}:frame;
}
