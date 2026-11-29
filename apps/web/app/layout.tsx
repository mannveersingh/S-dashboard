import "./globals.css";
import Shell from "@/components/Shell";
export const metadata = { title: "Surrey Immigration · Team Dashboard", robots: { index: false, follow: false } };
export default function RootLayout({ children }: { children: React.ReactNode }) {
  return <html lang="en"><body><Shell>{children}</Shell></body></html>;
}
