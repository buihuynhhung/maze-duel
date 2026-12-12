import { describe, expect, it } from 'vitest'
import { generateMaze, gridBeforeExit, optimalRoute, rotate, shortestPath, sides, sizes, validateMaze, walkable } from './maze'
import type { Difficulty } from './maze'

describe('sinh mê cung', () => {
  it.each(Object.keys(sizes) as Difficulty[])('cân bằng %s trên 100 seed', (difficulty) => {
    for (let seed = 0; seed < 100; seed++) {
      const maze = generateMaze(difficulty, Math.imul(0x9e3779b9, seed))
      expect(maze.size).toBe(sizes[difficulty])
      expect(validateMaze(maze)).toBe(true)
      expect([...maze.cells].reverse()).toEqual(maze.cells)
      expect(rotate(maze.starts.blue, maze.size)).toEqual(maze.starts.orange)
      expect(maze.keys.blue.map((key) => rotate(key, maze.size))).toEqual(maze.keys.orange)
      for (const side of sides) {
        for (const key of maze.keys[side]) {
          expect(shortestPath(gridBeforeExit(maze), maze.starts[side], key).length).toBeGreaterThan(1)
          expect(shortestPath(maze, key, maze.exit).length).toBeGreaterThan(1)
        }
      }
      expect(optimalRoute(maze, maze.starts.blue, maze.keys.blue).distance)
        .toBe(optimalRoute(maze, maze.starts.orange, maze.keys.orange).distance)
    }
  })

  it('lặp lại bố cục với cùng seed và loại bản đồ bị sửa mất đối xứng', () => {
    const maze = generateMaze('normal', 731)
    expect(generateMaze('normal', 731)).toEqual(maze)
    expect(generateMaze('normal', 732).cells).not.toEqual(maze.cells)
    const cells = [...maze.cells]
    cells[0] = 1
    expect(validateMaze({ ...maze, cells })).toBe(false)
    expect(walkable(maze, { x: -1, y: 2 })).toBe(false)
    expect(shortestPath(maze, maze.starts.blue, { x: 0, y: 0 })).toEqual([])
  })
})
