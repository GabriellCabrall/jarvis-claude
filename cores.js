// Esquemas de cores. Cada matriz transforma os tons de azul originais; as linhas somam 1, entao o branco continua branco.
import { Matrix3 } from 'three';

const CORES = {
  azul: [1, 0, 0, 0, 1, 0, 0, 0, 1],
  verde: [0.8, 0.2, 0, 0, 0, 1, 0.65, 0.35, 0],
  amarelo: [0, 0, 1, 0.1, 0.42, 0.48, 0.9, 0.1, 0],
  vermelho: [0, 0, 1, 0.75, 0.25, 0, 0.85, 0.15, 0],
};
export const matriz = (cor) => new Matrix3().set(...(CORES[cor] || CORES.azul));
export const TINT = 'uniform mat3 uTint; vec3 tint(vec3 c){ return uTint*c; }';
