# Core Data

Measured with Apple's framework on macOS 27.2.

## Behaviour

**Objects**

- Default values are there as soon as an object is made. `awakeFromInsert` runs then, `hasChanges` is true and the object's ID is temporary until the save.
- Setting one side of a relation sets the other at once.
- Setting a value back to what it was leaves `hasChanges` true and `changedValues()` empty.
- Every context has its own object for the same ID.

**Reading**

- A fetch sees what its own context has not saved. Other contexts do not.
- Strings sort by their characters: nothing first, then `3`, `A`, `B`, `a`, `b`.
- `BEGINSWITH` and the like tell capitals apart, unless `[c]` follows.

**Deleting**

- `isDeleted` is true at once, and false again after the save. After the save, `managedObjectContext` is nil.
- Related objects hear of it at the end of the event, or before the next fetch or save: `cascade` deletes them, `nullify` empties their side.
- With `deny`, the save fails with error 1600.
- A context stays changed after an unsaved object was deleted, although nothing is left to save.

**Saving**

- A missing value that is not optional fails the save with error 1570.
- `willSave` and `didSave` run for each changed object. The context posts `ObjectsDidChange`, `WillSave` and `DidSave`, in this order.
- `rollback()` brings back values and deleted objects.

**Two objects with the same unique value**

- By default the save fails with error 133021.
- With the policy where the object in memory wins, the older object stays and takes the newer values. The newer object belongs to no context any more and is empty.
- With the policy where the store wins, the newer object is dropped.

**Several contexts**

- A context sees the saves of another one only with `automaticallyMergesChangesFromParent` (off by default), a moment later, or after `refresh` or `mergeChanges`.
- A child saves into its parent. The parent then has changes of its own, and the ID stays temporary until the parent saves.

**Classes from a model file**

- An entity that has a parent does not get `Identifiable` again.
- A whole number that is not scalar is `NSNumber?`, a date is `Date?`, a relation to many is `NSSet?`, or `NSOrderedSet?` if it is ordered.

## Evidence

- `Tests/Apps/CoreData/Rules.swift` printed its lines with Apple's framework, and `Tests/BrowserTests/CoreDataTests.swift` expects the same.
- `Tests/PreviewCompilerTests/DataModelTests.swift` compares the classes with those of Xcode's `momc`.

## Open questions

- Two contexts that change the same object: the later save wins here. Apple's fails with a merge conflict.
- Migrations, history and spotlight.
- In which order `NSFetchedResultsController` reports several new objects. Here it is the order of the list.
- Foundation for the web writes the `NSNumber` 0 with decimals as `0.0`, Apple's as `0`.
