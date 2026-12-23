import { Checker } from "@/components/Checker";
import { LangProvider } from "@/components/LangContext";
import { aiIsOn } from "@/lib/gemini";

export default function Home() {
  return (
    <LangProvider>
      <Checker ai={aiIsOn()} />
    </LangProvider>
  );
}
