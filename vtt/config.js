// Configuração do Supabase (a chave Publishable PODE ficar no front-end).
// NUNCA coloque aqui a secret key / service_role.
const RAW_URL = "https://lcdexjnkfzncgsraymyy.supabase.co/rest/v1/";

// O supabase-js quer a URL base do projeto (sem /rest/v1/)
export const SUPABASE_URL = RAW_URL.replace(/\/rest\/v1\/?$/, "").replace(/\/+$/, "");
export const SUPABASE_PUBLISHABLE_KEY = "sb_publishable_b7xixbBqFD1lrDyfnIjP9A_dSZn6wDF";
export const MEDIA_BUCKET = "vtt-media";

// Recomendações exibidas nas janelas de upload
export const REC = {
  banner: { w: 1920, h: 1080, minW: 1280, minH: 720, maxMB: 3,  label: "1920 × 1080 px (16:9) · JPG/WebP/PNG · até ~3 MB" },
  map:    { w: 4000, h: 3000, minW: 1500, minH: 1000, maxMB: 15, label: "2000–4000 px no lado maior · JPG/WebP · até ~15 MB" },
  token:  { w: 512,  h: 512,  minW: 128,  minH: 128,  maxMB: 2,  label: "512 × 512 px (quadrado) · PNG com fundo transparente" },
  video:  { maxMB: 50, label: "MP4 (H.264/AAC) ou WebM · 1080p · até 50 MB" }
};
