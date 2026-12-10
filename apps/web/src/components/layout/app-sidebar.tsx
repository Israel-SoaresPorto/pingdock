import { Sidebar, SidebarContent, SidebarFooter } from "../ui/sidebar";

export default function AppSidebar({children}: {children?: React.ReactNode}) {
  return (
    <Sidebar collapsible="offcanvas" className="inset-y-[var(--header-height))] bottom-0 h-[calc(100vh-var(--header-height))] border-r border-border bg-background">
      <div className="flex flex-1 flex-col overflow-y-auto">
        <SidebarContent>{children}</SidebarContent>
      </div>
      <SidebarFooter />
    </Sidebar>
  );
}
