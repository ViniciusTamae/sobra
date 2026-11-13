export const ABAS = [
  { href: "/", label: "Mês" },
  { href: "/reserva", label: "Reserva" },
  { href: "/gastos", label: "Gastos" },
  { href: "/importar", label: "Importar" },
  { href: "/ajustes", label: "Ajustes" },
] as const;

export function isAbaAtiva(href: string, pathname: string) {
  return href === "/" ? pathname === "/" : pathname === href || pathname.startsWith(`${href}/`);
}
