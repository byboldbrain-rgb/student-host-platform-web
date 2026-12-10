'use client';
import {useState} from 'react';
import {ChevronDown,Package} from 'lucide-react';
import type {OperationsProductItem} from './product-item-types';
import c from './product-items.module.css';

function ProductPhoto({src,name}:{src:string|null|undefined;name:string}){
 const [failed,setFailed]=useState(false);
 let safe:string|null=null;
 try{if(src){const url=new URL(src);if(url.protocol==='https:'&&!url.username&&!url.password)safe=url.href;}}catch{}
 return <div className={c.photo}>{safe&&!failed?<img src={safe} alt={name} loading="lazy" decoding="async" referrerPolicy="no-referrer" onError={()=>setFailed(true)}/>:<span className={c.placeholder} aria-label="صورة المنتج غير متوفرة"><Package size={25}/></span>}</div>;
}
export default function ProductItems({items,expanded=false}:{items?:OperationsProductItem[];expanded?:boolean}){
 if(!items?.length)return <p className={c.empty}>لا توجد تفاصيل منتجات مسجلة</p>;
 return <details className={c.details} open={expanded||undefined}><summary className={c.summary}><span>تفاصيل المنتجات <span className={c.count}>{items.reduce((n,i)=>n+i.quantity,0)}</span></span><ChevronDown size={17} className={c.chevron}/></summary><div className={c.items}>{items.map(i=><div className={c.item} key={i.id}><ProductPhoto key={i.image_url??'none'} src={i.image_url} name={i.product_name_ar_snapshot}/><div className={c.info}><strong>{i.product_name_ar_snapshot}</strong>{i.variant_name_ar_snapshot&&<span className={c.variant}>{i.variant_name_ar_snapshot}</span>}{i.configuration_snapshot&&typeof i.configuration_snapshot==='object'&&Object.keys(i.configuration_snapshot).length>0?<details className={c.options}><summary>اختيارات وإضافات المنتج</summary><pre>{JSON.stringify(i.configuration_snapshot,null,2)}</pre></details>:null}</div><span className={c.quantity} aria-label={'الكمية '+i.quantity}>× {i.quantity}</span></div>)}</div></details>;
}
