import '../styles/studio.css'
import { T, C, UI } from '@/config/tenant'

export const metadata = {
  title: `${T.title}`,
  description: `${T.description}`,
}

export default function RootLayout({ children }) {
  return (
    <html lang="fr">
      {UI.fontCss && (
        <head>
          <link rel="preconnect" href="https://fonts.googleapis.com" />
          <link rel="preconnect" href="https://fonts.gstatic.com" crossOrigin="" />
          <link rel="stylesheet" href={UI.fontCss} />
          {/* Les champs et boutons n'héritent pas de la police par défaut. */}
          <style>{'button,input,textarea,select{font-family:inherit}'}</style>
        </head>
      )}
      <body style={{ margin: 0, padding: 0, background: `${C.bg}`,
        ...(UI.theme === 'light' ? { color: C.text, fontFamily: UI.fontText } : {}) }}>
        {children}
      </body>
    </html>
  )
}
