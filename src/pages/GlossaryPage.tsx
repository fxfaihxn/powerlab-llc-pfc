import {useState} from 'react'
import {BookOpen,Search} from 'lucide-react'
import {allCategories as categories,searchTerms,type Category} from '../data/glossary'
import {Formula} from '../components/Formula'

export function GlossaryPage({initial}:{initial:string}){
  const [query,setQuery]=useState(initial)
  const [category,filter]=useState<Category>()
  const terms=searchTerms(query,category)
  return <>
    <div className="lookup">
      <h1><BookOpen/>术语词典 <small>{terms.length} 个词条</small></h1>
      <label><Search/><input type="search" aria-label="搜索术语" placeholder="搜索 IQ、DAB、CAN 或 PMBus"
        value={query} onChange={e=>setQuery(e.target.value)}/></label>
      <div className="filters" role="group" aria-label="术语分类">
        {[undefined,...categories].map(item=><button key={item??'all'} aria-pressed={item===category}
          onClick={()=>filter(item)}>{item??'全部'}</button>)}
      </div>
    </div>
    <div className="entries" key={category+'-'+query}>
      {terms.map(t=><article className="glass entry" key={t.id} data-group={categories.indexOf(t.category)}>
        <small>{t.category}</small>
        <h2><b>{t.id}</b>{t.name.replace(t.id,'').trim()}</h2>
        <div lang="en">{t.english}</div>
        <strong>{t.plain}</strong>
        <p>{t.role}</p>
        {t.math&&<Formula math={t.math} block/>}
        <p className="note">{t.tip}</p>
      </article>)}
      {!terms.length&&<div className="empty">没有匹配的词条。<button onClick={()=>{filter(undefined);setQuery('')}}>查看全部</button></div>}
    </div>
  </>
}
