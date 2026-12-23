import type { FormRecipe } from "./types";
import { RECIPES_A } from "./recipesA";
import { RECIPES_B } from "./recipesB";
import { RECIPES_C } from "./recipesC";

export const RECIPES: FormRecipe[] = [...RECIPES_A, ...RECIPES_B, ...RECIPES_C];
