'use client';
import {useState,type ReactNode} from 'react';
import {ChevronDown} from 'lucide-react';
import styles from '@/app/admin/now/finance/delivery-partners/staff-dashboard.module.css';
import zone from './zone-dashboard.module.css';
export default function CompactOrderRow({order,state,eta,directAction,actionLabel,actionPanel,details,extraAction,blocked}:{order:ReactNode;state:ReactNode;eta:ReactNode;directAction:ReactNode;actionLabel?:string;actionPanel:ReactNode;details:ReactNode;extraAction?:boolean;blocked?:string}){
 const [open,setOpen]=useState<'details'|'action'|null>(null);
 const toggle=(v:'details'|'action')=>setOpen(x=>x===v?null:v);
 return <article className={zone.row}><div className={zone.rowGrid}><div className={zone.orderIdentity}>{order}</div><div className={zone.rowState}>{state}</div><div className={zone.rowEta}>{eta}</div><div className={zone.rowActions}>{directAction}{actionLabel&&<button type="button" className={styles.primary+' '+zone.actionButton} aria-expanded={open==='action'} onClick={()=>toggle('action')}>{actionLabel}</button>}{blocked&&<small>{blocked}</small>}<button type="button" className={styles.secondary+' '+zone.detailButton} onClick={()=>toggle('details')} aria-expanded={open==='details'}>التفاصيل <ChevronDown size={15}/></button>{extraAction&&<button type="button" className={zone.textAction} onClick={()=>toggle('action')} aria-expanded={open==='action'}>تجميع</button>}</div></div>{open==='action'&&actionPanel&&<div className={zone.expanded}>{actionPanel}</div>}{open==='details'&&<div className={zone.expanded}>{details}</div>}</article>;
}
