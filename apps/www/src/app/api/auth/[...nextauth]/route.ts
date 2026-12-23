import { handlers } from "@/auth";
import { wrapAuthHandlers } from "@/lib/auth-cookies";

export const { GET, POST } = wrapAuthHandlers(handlers);
