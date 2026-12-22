/** Resolve A x = z por eliminação de Gauss com pivoteamento parcial. Altera A e z. */
export function solveLinear(A: number[][], z: number[]): number[] {
  const n = z.length;
  for (let col = 0; col < n; col++) {
    let pivot = col;
    for (let row = col + 1; row < n; row++) {
      if (Math.abs(A[row][col]) > Math.abs(A[pivot][col])) pivot = row;
    }
    if (Math.abs(A[pivot][col]) < 1e-14) throw new Error("sistema sem solução única");
    [A[col], A[pivot]] = [A[pivot], A[col]];
    [z[col], z[pivot]] = [z[pivot], z[col]];
    for (let row = col + 1; row < n; row++) {
      const factor = A[row][col] / A[col][col];
      if (factor === 0) continue;
      for (let k = col; k < n; k++) A[row][k] -= factor * A[col][k];
      z[row] -= factor * z[col];
    }
  }
  const x = new Array<number>(n).fill(0);
  for (let row = n - 1; row >= 0; row--) {
    let sum = z[row];
    for (let k = row + 1; k < n; k++) sum -= A[row][k] * x[k];
    x[row] = sum / A[row][row];
  }
  return x;
}
