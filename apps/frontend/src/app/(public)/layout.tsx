export default function PublicLayout({ children }: { children: React.ReactNode }) {
  return (
    <div className="scrollbar-hide flex min-h-0 flex-1 flex-col overflow-y-auto overscroll-contain">
      {children}
    </div>
  );
}
