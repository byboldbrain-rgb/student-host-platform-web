export type Coord=[number,number]; // longitude, latitude
export const HADABA_PICKUP:Coord=[31.097969,27.086191];
export function validCoord(p:unknown):p is Coord{return Array.isArray(p)&&p.length===2&&p.every(x=>typeof x==='number'&&Number.isFinite(x))&&Math.abs(p[0])<=180&&Math.abs(p[1])<=90&&(p[0]!==0||p[1]!==0)}
export function distance(a:Coord,b:Coord){const rad=Math.PI/180,dlat=(b[1]-a[1])*rad,dlon=(b[0]-a[0])*rad;const h=Math.sin(dlat/2)**2+Math.cos(a[1]*rad)*Math.cos(b[1]*rad)*Math.sin(dlon/2)**2;return 12742000*Math.asin(Math.sqrt(Math.min(1,h)))}
export function orderStops(cost:(number|null)[][]):number[]{
 const n=cost.length-1;
 const edge=(a:number,b:number)=>{const x=cost[a]?.[b];return typeof x==='number'&&Number.isFinite(x)&&x>=0?x:Infinity};
 if(n<=0)return [];
 // Fixed origin, free endpoint: exact Held–Karp for small walking batches.
 if(n<=12){
  const total=1<<n,dp=new Float64Array(total*n).fill(Infinity),prev=new Int16Array(total*n).fill(-1);
  for(let j=0;j<n;j++)dp[(1<<j)*n+j]=edge(0,j+1);
  for(let mask=1;mask<total;mask++)for(let j=0;j<n;j++)if(mask&(1<<j)){const value=dp[mask*n+j];if(!Number.isFinite(value))continue;for(let k=0;k<n;k++)if(!(mask&(1<<k))){const m=mask|(1<<k),v=value+edge(j+1,k+1);if(v<dp[m*n+k]){dp[m*n+k]=v;prev[m*n+k]=j;}}}
  let mask=total-1,j=0;for(let k=1;k<n;k++)if(dp[mask*n+k]<dp[mask*n+j])j=k;
  if(!Number.isFinite(dp[mask*n+j]))throw Error('unreachable');
  const result:number[]=[];while(j>=0){result.push(j+1);const p=prev[mask*n+j];mask^=1<<j;j=p;}return result.reverse();
 }
 // Larger batches: nearest-neighbor followed by improving reversals, including asymmetric walking costs.
 const left=new Set(Array.from({length:n},(_,i)=>i+1)),result:number[]=[];let a=0;
 while(left.size){const b=[...left].sort((x,y)=>edge(a,x)-edge(a,y)||x-y)[0];result.push(b);left.delete(b);a=b;}
 const score=(r:number[])=>r.reduce((s,b,i)=>s+edge(i?r[i-1]:0,b),0);
 for(let pass=0;pass<6;pass++){let improved=false;for(let i=0;i<n-1;i++)for(let j=i+1;j<n;j++){const r=[...result.slice(0,i),...result.slice(i,j+1).reverse(),...result.slice(j+1)];if(score(r)+.01<score(result)){result.splice(0,n,...r);improved=true;}}if(!improved)break;}
 if(!Number.isFinite(score(result)))throw Error('unreachable');return result;
}
export type WalkingPlan={ids:string[];origin:Coord;line:Coord[];distanceM:number|null;durationS:number|null;legs:{id:string;distanceM:number;durationS:number;line?:Coord[]}[];source:'walking'|'approximate';warning?:string};
