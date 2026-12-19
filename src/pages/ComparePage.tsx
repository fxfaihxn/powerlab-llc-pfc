import {useState} from 'react'
import {ArrowUpRight,ArrowLeftRight,Columns2} from 'lucide-react'
import {categories,headers,options,popular,differences,keyOf,findOption,type Option} from '../data/compare'
export function ComparePage({open}:{open:(o:Option)=>void}){
  const [tab,setTab]=useState(0), [pair,setPair]=useState(['boost-ccm','totem-pole'])
  const [a,b]=pair.map(findOption), rows=differences(a,b)
  function pick(i:number,id:string){
    const next=pair.map((v,k)=>k===i?id:v===id?pair[i]:v)
    setPair(next); setTab(findOption(id).group)
  }
  return <div className="compare">
    <div className="compare-head"><h1><Columns2/>拓扑对比</h1>
      {popular.map(([label,l,r])=><button key={l} aria-pressed={pair[0]===l&&pair[1]===r} onClick={()=>{setPair([l,r]);setTab(findOption(l).group)}}>{label}</button>)}
    </div>
    <div className="pair" aria-label="三大核心差异">{[a,b].map((o,i)=><article key={i} className="glass">
      <div><b>{i?'B':'A'}</b><select aria-label={'对比拓扑 '+(i?'B':'A')} value={pair[i]} onChange={e=>pick(i,e.target.value)}>
        {categories.map((title,k)=><optgroup key={title} label={title}>{options.filter(x=>x.group===k).map(x=>
          <option key={keyOf(x)} value={keyOf(x)}>{x.name}</option>)}</optgroup>)}
      </select><button onClick={()=>open(o)}>打开该实验 <ArrowUpRight/></button></div>
      {rows.map(([field,...values],k)=><p key={field}><span><i>0{k+1}</i>{field}</span>{values[i]}</p>)}
    </article>)}
      <button aria-label="交换两侧" onClick={()=>setPair([pair[1],pair[0]])}><ArrowLeftRight/></button>
    </div>
    <div className="compare-head"><h2>选型总表</h2>
      {categories.map((title,i)=><button aria-pressed={i===tab} onClick={()=>setTab(i)} key={title}>{title}</button>)}
      <small>典型工况参考 · 功率与性能随器件、负载和控制策略变化</small>
    </div>
    <div className="glass table-scroll"><table><thead><tr><th>拓扑 / 协议</th>{headers[tab].map(h=><th key={h}>{h}</th>)}</tr></thead>
      <tbody>{options.filter(o=>o.group===tab).map(o=><tr key={keyOf(o)}><th><button onClick={()=>open(o)}>{o.name} <ArrowUpRight/></button></th>
        {o.values.map((value,i)=><td key={i}>{value}</td>)}</tr>)}</tbody></table></div>
  </div>
}
