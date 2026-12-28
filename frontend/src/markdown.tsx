import Markdown from "react-markdown"
import math from "remark-math"
import gfm from "remark-gfm"
import katex from "rehype-katex"
import "katex/dist/katex.min.css"
export function MD({ text }: { text: string }) {
  return (
    <div className="markdown">
      <Markdown
        skipHtml
        disallowedElements={["img"]}
        remarkPlugins={[gfm, math]}
        rehypePlugins={[[katex, { trust: false, maxSize: 20, maxExpand: 500 }]]}
      >
        {text}
      </Markdown>
    </div>
  )
}
