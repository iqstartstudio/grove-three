import { defineConfig } from 'vite'

// Cache Three's core math and geometry separately from the renderer and viewer.
export default defineConfig({
  base: './',
  build: {
    rolldownOptions: {
      input: ['index.html', 'examples/tree.html', 'examples/forest.html'],
      output: {
        codeSplitting: {
          groups: [{ name: 'three-core', test: /three\.core\.js$/ }],
        },
      },
    },
  },
})
