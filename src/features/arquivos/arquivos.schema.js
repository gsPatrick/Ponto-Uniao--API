import { z } from "zod";
import { id } from "../../utils/campos.js";
export const porId = { params: z.object({ id }) };
