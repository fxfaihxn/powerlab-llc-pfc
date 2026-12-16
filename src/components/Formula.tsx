import { memo } from 'react'
import katex from 'katex'

export const Formula = memo(function Formula({math, block = false}: {math: string, block?: boolean}) {
  const Tag = block ? 'div' : 'span'
  try {
    const html = katex.renderToString(math, {
      displayMode: block, throwOnError: true, trust: false, maxSize: 12, maxExpand: 500,
    })
    return <Tag className="formula" dangerouslySetInnerHTML={{__html: html}} />
  } catch {
    return <Tag className="formula">{math}</Tag>
  }
})
