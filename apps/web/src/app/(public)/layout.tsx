/** Public booking pages. Each page resolves its locale (`?lang` > Accept-Language > host). */
export default function PublicLayout({ children }: { children: React.ReactNode }) {
  return <div className="flex min-h-svh flex-col bg-background sm:bg-muted/60 sm:dark:bg-background">{children}</div>;
}
