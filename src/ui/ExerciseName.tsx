import { splitExercise } from '../data/areas'

/** Nome à esquerda e a série (3x12, 30s, 20min) no fim da linha. */
export function ExerciseName({ text }: { text: string }) {
  const { name, series } = splitExercise(text)
  return <><span className="grow"><span>{name}</span></span>{series && <span className="series">{series}</span>}</>
}
