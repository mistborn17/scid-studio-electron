import 'react'

// chessground draws pieces as <piece class="white king">; the position editor's spare pieces reuse its images.
declare module 'react' {
  namespace JSX {
    interface IntrinsicElements {
      piece: React.DetailedHTMLProps<React.HTMLAttributes<HTMLElement>, HTMLElement>
    }
  }
}
