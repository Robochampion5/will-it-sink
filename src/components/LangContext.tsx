'use client'

import { createContext, useContext, useEffect, useState, type ReactNode } from 'react'
import { rememberedLang, rememberLang } from '@/lib/lang'
import { TEXT, type Lang } from '@/lib/text'

// Without a provider, as in a component test, everything is English and there is no switch.
const LangContext = createContext<{ lang: Lang; setLang: ((lang: Lang) => void) | null }>({ lang: 'en', setLang: null })

export function useLang() {
  const { lang, setLang } = useContext(LangContext)
  return { lang, setLang, t: TEXT[lang] }
}

export function LangProvider({ children }: { children: ReactNode }) {
  const [lang, setLang] = useState<Lang>('en') // the prerendered page is English
  useEffect(() => {
    // Once, after mount: the prerendered page can't know the stored choice.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setLang(rememberedLang())
  }, [])
  useEffect(() => {
    document.documentElement.lang = lang
  }, [lang])
  const choose = (next: Lang) => {
    rememberLang(next)
    setLang(next)
  }
  return <LangContext value={{ lang, setLang: choose }}>{children}</LangContext>
}
