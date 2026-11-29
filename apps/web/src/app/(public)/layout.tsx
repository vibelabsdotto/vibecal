/** Public booking pages. Each page resolves its locale (`?lang` > Accept-Language > host). */
export default function PublicLayout({ children }: { children: React.ReactNode }) {
  return <div className="flex min-h-svh flex-col bg-background">{children}</div>;
}
