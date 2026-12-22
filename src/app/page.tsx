import { Checker } from "@/components/Checker";
import { LangProvider } from "@/components/LangContext";

export default function Home() {
  return (
    <LangProvider>
      <Checker />
    </LangProvider>
  );
}
