import Testing

@Suite struct GraphicsTests {
    /// Browsers take the graphics device away when its process stops, as when the computer sleeps or runs out of memory.
    @Test(arguments: ["Examples/Canyon/Canyon", "Examples/Darkroom/Darkroom", "Tests/Apps/Effects"])
    func drawsAgainOnANewDevice(app: String) async throws {
        try await withApp(app) { page in
            let before = try await page.screenshot()
            // For a moment after such a stop, browsers have no device to give, or fail to.
            _ = try await page.evaluate(
                """
                const real = navigator.gpu.requestAdapter.bind(navigator.gpu)
                const answers = [async () => null, async () => { throw new Error('Not yet') }]
                navigator.gpu.requestAdapter = () => (answers.shift() ?? real)()
                0
                """)
            try await page.stopGraphics()
            try await page.settle()
            #expect(try await page.screenshot() == before)
        }
    }
}
