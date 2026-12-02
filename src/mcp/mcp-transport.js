let clientTransport;
let serverTransport;

/**
 * Initializes and retrieves the singleton in-memory transport pair
 * for communicating between the MCP Client (chat service) and MCP Server.
 */
async function getTransports() {
  if (!clientTransport || !serverTransport) {
    const { InMemoryTransport } = await import('@modelcontextprotocol/sdk/inMemory.js');
    const linkedPair = InMemoryTransport.createLinkedPair();
    clientTransport = linkedPair[0];
    serverTransport = linkedPair[1];
  }
  return { clientTransport, serverTransport };
}

module.exports = { getTransports };
