# SwiftData

Measured with Apple's framework on macOS 27.2.

## Behaviour

**Relations**

- Setting one side of a relation sets the other at once: before either model is inserted, and also inside an initializer.
- Without `inverse:`, a relation to one model finds its other side by the types. Two lists of each other do not.
- Inserting a model stores the models it is related to. A model that is linked to a stored one is stored too.

**Reading**

- A fetch sees inserts, changes and deletions that have not been saved.

**Deleting**

- With `.cascade`, a fetch no longer finds the related models, before any save.
- `isDeleted` is true until the save and false after it. After the save, `modelContext` is nil.
- Other models keep their relation to a deleted one until the save, and then lose it.
- `delete(model:where:)` deletes what the predicate finds.

**Two models with the same unique value**

- Both exist until the save. Then the older object stays and takes the values of the newer one.
- It keeps its own relations if the newer one has none.
- What is written to the newer object afterwards does not reach the older one.

**Saving**

- `rollback()` puts back the saved values and removes what was inserted.
- `transaction` saves at its end.
- `id` is the `PersistentIdentifier`, unless the model has an `id` of its own.

**Containers**

- Two containers of the same file have the same models. One in memory has its own.

## Evidence

- `Rules` in `Tests/Apps/Models.swift` printed these answers with Apple's framework, and `Tests/BrowserTests/ModelTests.swift` expects the same.

- `Files` in the same app, for the containers, on macOS too.

## Open questions

- History, migrations and models that inherit from each other.
- When autosave runs.
