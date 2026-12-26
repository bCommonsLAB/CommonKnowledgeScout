/**
 * Eine Library-Kennung gehoert zu genau einem Konto. Wer im Konto steht, gilt
 * als Owner (`LibraryService.isOwner`); darum darf eine Library, die schon
 * einem anderen Konto gehoert, nie in ein weiteres geschrieben werden.
 */
export class FremdeLibraryFehler extends Error {
  constructor(libraryId: string) {
    super(`Die Library ${libraryId} gehört einem anderen Konto — nichts gespeichert.`)
    this.name = 'FremdeLibraryFehler'
  }
}
