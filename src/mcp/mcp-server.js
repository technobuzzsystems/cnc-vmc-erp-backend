const { getTransports } = require('./mcp-transport');
const jobcardService = require('../services/jobcard.service');
const customerService = require('../services/customer.service');
const sheetInventoryService = require('../services/sheetInventory.service');

async function startMcpServer() {
  const { Server } = await import('@modelcontextprotocol/sdk/server/index.js');
  const { ListToolsRequestSchema, CallToolRequestSchema } = await import('@modelcontextprotocol/sdk/types.js');
  
  const server = new Server({
    name: "erp-mcp-server",
    version: "1.2.0"
  }, {
    capabilities: { tools: {} }
  });

  // Register Available Tools
  server.setRequestHandler(ListToolsRequestSchema, async () => {
    return {
      tools: [
        {
          name: "getActiveJobCards",
          description: "Get a list of all active job cards on the production floor across all stages (Pending, Cutting, Bending, etc.). Useful when the user asks 'how many active job cards' or 'what jobs are running'. Returns an array of job cards with status and material.",
          inputSchema: { type: "object", properties: {} }
        },
        {
          name: "getDashboardSummary",
          description: "Get the ERP dashboard summary metrics including total active jobs, pipeline counts, and outstanding balances.",
          inputSchema: { type: "object", properties: {} }
        },
        {
          name: "getJobCardDetails",
          description: "Search for a specific job card by its job number (e.g. JC-2026-000032) to get full details including status, material, client, and workflow stage.",
          inputSchema: {
            type: "object",
            properties: {
              job_number: { type: "string", description: "The job number to search for (e.g. JC-2026-000032)" }
            },
            required: ["job_number"]
          }
        },
        {
          name: "getCustomerDetails",
          description: "Search for a customer by name to get their details, contact info, and outstanding balance.",
          inputSchema: {
            type: "object",
            properties: {
              search_query: { type: "string", description: "The customer name to search for" }
            },
            required: ["search_query"]
          }
        },
        {
          name: "getSheetInventory",
          description: "Check the current sheet inventory. You can optionally filter by material name (e.g. 'Mild Steel') or thickness.",
          inputSchema: {
            type: "object",
            properties: {
              search_query: { type: "string", description: "Optional. Material name or thickness to filter by." }
            }
          }
        },
        {
          name: "getMachineStatus",
          description: "Check the status of all shop floor machines, including whether they are active or idle.",
          inputSchema: { type: "object", properties: {} }
        },
        {
          name: "getPendingInquiries",
          description: "Check the latest pending inquiries or leads from customers.",
          inputSchema: { type: "object", properties: {} }
        },
        {
          name: "getPurchaseOrderDetails",
          description: "Search for a specific Purchase Order by its PO number (e.g. PO-2026-000001) to check if materials have been ordered or received.",
          inputSchema: {
            type: "object",
            properties: {
              po_number: { type: "string", description: "The purchase order number" }
            },
            required: ["po_number"]
          }
        }
      ]
    };
  });

  // Handle Tool Execution
  server.setRequestHandler(CallToolRequestSchema, async (request) => {
    const { name, arguments: args } = request.params;
    const adminReqUser = { role_code: 'ADMIN', role: 'Admin' }; // Mock standard admin context for service calls

    try {
      if (name === "getActiveJobCards") {
        // Fetch all jobs and filter active ones to match Dashboard's 24 count
        const result = await jobcardService.list({ limit: 500 }, adminReqUser);
        const activeJobs = (result.jobCards || []).filter(jc => 
          !['Completed', 'Delivered', 'Cancelled'].includes(jc.status)
        );
        
        const strippedData = activeJobs.map(jc => ({
          job_number: jc.job_id,
          status: jc.status,
          customer_name: jc.client || (jc.customer ? jc.customer.company_name : 'Unknown'),
          material: jc.material
        })).slice(0, 50);
        return { content: [{ type: "text", text: JSON.stringify({ count: strippedData.length, data: strippedData, totalActive: activeJobs.length }) }] };
      }

      if (name === "getDashboardSummary") {
        const adminDashboardService = require('../services/adminDashboard.service');
        const metrics = await adminDashboardService.getAdminDashboardMetrics();
        return { content: [{ type: "text", text: JSON.stringify(metrics) }] };
      }

      if (name === "getJobCardDetails") {
        const result = await jobcardService.list({ search: args.job_number, limit: 5 }, adminReqUser);
        return { content: [{ type: "text", text: JSON.stringify({ results: result.jobCards || [] }) }] };
      }

      if (name === "getCustomerDetails") {
        const result = await customerService.list({ search: args.search_query, limit: 5 }, adminReqUser);
        return { content: [{ type: "text", text: JSON.stringify({ results: result.data || result.customers || result }) }] };
      }

      if (name === "getSheetInventory") {
        const result = await sheetInventoryService.list({ search: args.search_query, limit: 20 }, adminReqUser);
        return { content: [{ type: "text", text: JSON.stringify({ results: result.data || result.inventory || result }) }] };
      }

      if (name === "getMachineStatus") {
        const machineService = require('../services/machine.service');
        const result = await machineService.list({ limit: 50 }, adminReqUser);
        const strippedData = (result.machines || result || []).map(m => ({
          name: m.name || m.machine_name,
          power: m.power,
          status: m.status,
          active_jobs: m.active_jobs || 0,
        }));
        return { content: [{ type: "text", text: JSON.stringify({ data: strippedData }) }] };
      }

      if (name === "getPendingInquiries") {
        const inquiryService = require('../services/inquiry.service');
        const result = await inquiryService.list({ status: 'Pending', limit: 10 }, adminReqUser);
        return { content: [{ type: "text", text: JSON.stringify({ results: result.data || result.inquiries || result }) }] };
      }

      if (name === "getPurchaseOrderDetails") {
        const purchaseOrderService = require('../services/purchaseOrder.service');
        const result = await purchaseOrderService.list({ search: args.po_number, limit: 5 }, adminReqUser);
        return { content: [{ type: "text", text: JSON.stringify({ results: result.data || result.purchaseOrders || result }) }] };
      }

      throw new Error(`Tool not found: ${name}`);
    } catch (err) {
      console.error(`[MCP Server] Error executing tool ${name}:`, err);
      return {
        content: [{ type: "text", text: JSON.stringify({ error: `Error executing tool ${name}: ${err.message}` }) }],
        isError: true
      };
    }
  });

  const { serverTransport } = await getTransports();
  await server.connect(serverTransport);
  console.log("[MCP Server] Initialized and connected via InMemoryTransport");
  
  return server;
}

module.exports = { startMcpServer };
