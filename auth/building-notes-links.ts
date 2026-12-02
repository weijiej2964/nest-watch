export function buildingNotesLinks(bin: string | null, address: string | null) {
  const params = new URLSearchParams();
  if (bin && /^\d{7}$/.test(bin)) {
    params.set("bin", bin);
    if (address) params.set("address", address);
  }
  const search = params.size ? `?${params}` : "";
  return {
    login: `/login${search}`,
    register: `/register${search}`,
    afterAuth: search ? `/details${search}#community-notes` : "/",
  };
}
