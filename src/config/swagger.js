const swaggerJsdoc = require('swagger-jsdoc');
const swaggerUi = require('swagger-ui-express');

const options = {
  definition: {
    openapi: '3.0.0',
    info: {
      title: 'Laser & Bending ERP API',
      version: '1.0.0',
      description: 'API Documentation for Laser & Bending ERP Management System',
      contact: {
        name: 'Laser ERP Support',
        email: 'support@lasererp.com',
      },
    },
    servers: [
      {
        url: 'http://localhost:3000',
        description: 'Development server',
      },
    ],
    components: {
      securitySchemes: {
        bearerAuth: {
          type: 'http',
          scheme: 'bearer',
          bearerFormat: 'JWT',
          description: 'Enter your JWT token in the format: <token_value>',
        },
      },
      schemas: {
        User: {
          type: 'object',
          properties: {
            id: { type: 'integer', example: 1 },
            user_code: { type: 'string', example: 'USR-000001' },
            full_name: { type: 'string', example: 'John Doe' },
            username: { type: 'string', example: 'john.doe' },
            email: { type: 'string', format: 'email' },
            role: { type: 'string', example: 'Admin' },
            role_id: { type: 'integer', example: 1 },
            role_code: { type: 'string', example: 'ADMIN', nullable: true },
            status: { type: 'string', enum: ['Active', 'Inactive'], example: 'Active' },
            created_at: { type: 'string', format: 'date-time' },
            updated_at: { type: 'string', format: 'date-time' },
          },
        },
        UserMaster: {
          allOf: [
            { $ref: '#/components/schemas/User' },
            {
              type: 'object',
              properties: {
                creator: {
                  type: 'object',
                  nullable: true,
                  properties: {
                    id: { type: 'integer' },
                    username: { type: 'string' },
                    email: { type: 'string', format: 'email' },
                    full_name: { type: 'string' },
                  },
                },
                updater: {
                  type: 'object',
                  nullable: true,
                  properties: {
                    id: { type: 'integer' },
                    username: { type: 'string' },
                    email: { type: 'string', format: 'email' },
                    full_name: { type: 'string' },
                  },
                },
              },
            },
          ],
        },
        UserMasterCreate: {
          type: 'object',
          required: ['full_name', 'username', 'email', 'password', 'role_id'],
          properties: {
            full_name: { type: 'string', example: 'John Doe' },
            username: { type: 'string', example: 'john.doe' },
            email: { type: 'string', format: 'email', example: 'user@lasererp.com' },
            password: { type: 'string', format: 'password', example: 'Admin@123' },
            role_id: { type: 'integer', example: 2, description: 'Single assigned role ID' },
            status: { type: 'string', enum: ['Active', 'Inactive'], default: 'Active' },
          },
        },
        UserMasterUpdate: {
          type: 'object',
          properties: {
            full_name: { type: 'string', example: 'John Doe' },
            username: { type: 'string', example: 'john.doe' },
            email: { type: 'string', format: 'email', example: 'user@lasererp.com' },
            password: { type: 'string', format: 'password', example: 'Admin@123' },
            role_id: { type: 'integer', example: 2, description: 'Change assigned role' },
            status: { type: 'string', enum: ['Active', 'Inactive'] },
          },
        },
        UserResetPasswordRequest: {
          type: 'object',
          required: ['new_password'],
          properties: {
            new_password: {
              type: 'string',
              format: 'password',
              example: 'Admin@123',
              description: 'Must meet strong password policy',
            },
          },
        },
        UserListResponse: {
          type: 'object',
          properties: {
            total: { type: 'integer', example: 25 },
            page: { type: 'integer', example: 1 },
            limit: { type: 'integer', example: 10 },
            users: {
              type: 'array',
              items: { $ref: '#/components/schemas/UserMaster' },
            },
          },
        },
        ActiveRoleOption: {
          type: 'object',
          properties: {
            id: { type: 'integer', example: 1 },
            name: { type: 'string', example: 'Admin' },
            role_code: { type: 'string', example: 'ADMIN' },
            status: { type: 'string', enum: ['Active', 'Inactive'], example: 'Active' },
          },
        },
        Customer: {
          type: 'object',
          required: ['name', 'company_name', 'mobile'],
          properties: {
            id: { type: 'integer', example: 1 },
            customer_code: { type: 'string', example: 'CUS-000001' },
            name: { type: 'string' },
            company_name: { type: 'string' },
            gst_number: { type: 'string', nullable: true },
            contact_person: { type: 'string', nullable: true },
            mobile: { type: 'string' },
            email: { type: 'string', format: 'email', nullable: true },
            address: { type: 'string', nullable: true },
            outstanding_amount: { type: 'number', format: 'float', default: 0.00 },
            created_at: { type: 'string', format: 'date-time' },
            updated_at: { type: 'string', format: 'date-time' }
          }
        },
        Drawing: {
          type: 'object',
          required: ['filename', 'file_path', 'file_type'],
          properties: {
            id: { type: 'integer', example: 1 },
            drawing_code: { type: 'string', example: 'DRW-000001' },
            inquiry_id: { type: 'integer', nullable: true, example: 1 },
            filename: { type: 'string' },
            file_path: { type: 'string' },
            file_type: { type: 'string' },
            version: { type: 'integer', default: 1 },
            is_approved: { type: 'boolean', default: false },
            approved_by: { type: 'integer', nullable: true, example: 1 },
            created_at: { type: 'string', format: 'date-time' },
            updated_at: { type: 'string', format: 'date-time' }
          }
        },
        Estimation: {
          type: 'object',
          properties: {
            id: { type: 'integer', example: 1 },
            estimation_code: { type: 'string', example: 'EST-000001' },
            inquiry_id: { type: 'integer', nullable: true, example: 1 },
            drawing_id: { type: 'integer', nullable: true, example: 1 },
            material_cost: { type: 'number', format: 'float', default: 0.00 },
            cutting_cost: { type: 'number', format: 'float', default: 0.00 },
            bending_cost: { type: 'number', format: 'float', default: 0.00 },
            labour_cost: { type: 'number', format: 'float', default: 0.00 },
            machine_cost: { type: 'number', format: 'float', default: 0.00 },
            gas_cost: { type: 'number', format: 'float', default: 0.00 },
            overhead_cost: { type: 'number', format: 'float', default: 0.00 },
            total_estimated_cost: { type: 'number', format: 'float', default: 0.00 },
            profit_margin_pct: { type: 'number', format: 'float', default: 20.00 },
            quoted_price: { type: 'number', format: 'float', default: 0.00 },
            created_at: { type: 'string', format: 'date-time' },
            updated_at: { type: 'string', format: 'date-time' }
          }
        },
        Inquiry: {
          type: 'object',
          required: ['customer_id'],
          properties: {
            id: { type: 'integer', example: 1 },
            inquiry_code: { type: 'string', example: 'INQ-000001' },
            customer_id: { type: 'integer', example: 1 },
            source: { type: 'string', enum: ['Email', 'WhatsApp', 'Manual'], default: 'Manual' },
            status: { type: 'string', enum: ['Received', 'Estimated', 'Quoted', 'Approved', 'Rejected'], default: 'Received' },
            notes: { type: 'string', nullable: true },
            created_at: { type: 'string', format: 'date-time' },
            updated_at: { type: 'string', format: 'date-time' }
          }
        },
        JobCard: {
          type: 'object',
          required: ['job_number', 'customer_id', 'material_name', 'thickness_mm'],
          properties: {
            id: { type: 'integer', example: 1 },
            job_number: { type: 'string', example: 'JC-2026-000001' },
            customer_id: { type: 'integer', example: 1 },
            drawing_id: { type: 'integer', nullable: true, example: 1 },
            programmer_name: { type: 'string', nullable: true },
            auto_card_drawing: { type: 'boolean', default: false },
            with_material: { type: 'boolean', default: false },
            material_name: { type: 'string' },
            thickness_mm: { type: 'number', format: 'float' },
            gas_type: { type: 'string', enum: ['Oxygen', 'Nitrogen', 'Air'], default: 'Oxygen' },
            machine_no: { type: 'integer', nullable: true },
            machine_operator: { type: 'string', nullable: true },
            bending_required: { type: 'boolean', default: false },
            bending_drawing_attached: { type: 'boolean', default: false },
            bending_operator: { type: 'string', nullable: true },
            date_of_dispatch: { type: 'string', format: 'date', nullable: true },
            status: { type: 'string', enum: ['Pending', 'Cutting', 'Bending', 'QC', 'Dispatch', 'Invoiced', 'Completed'], default: 'Pending' },
            customer_challan_no: { type: 'string', nullable: true },
            our_bill_challan: { type: 'string', nullable: true },
            customer_po_no: { type: 'string', nullable: true },
            billing_date: { type: 'string', format: 'date', nullable: true },
            created_at: { type: 'string', format: 'date-time' },
            updated_at: { type: 'string', format: 'date-time' }
          }
        },
        JobCardProcess: {
          type: 'object',
          required: ['job_card_id', 'particular', 'required_qty'],
          properties: {
            id: { type: 'integer', example: 1 },
            job_card_id: { type: 'integer', example: 1 },
            particular: { type: 'string' },
            required_qty: { type: 'integer' },
            actual_qty: { type: 'integer', default: 0 },
            remark: { type: 'string', nullable: true },
            created_at: { type: 'string', format: 'date-time' },
            updated_at: { type: 'string', format: 'date-time' }
          }
        },
        Machine: {
          type: 'object',
          required: ['name', 'type'],
          properties: {
            id: { type: 'integer', example: 1 },
            machine_code: { type: 'string', example: 'MCH-000001' },
            name: { type: 'string' },
            type: { type: 'string', enum: ['Laser', 'Bending'] },
            capacity: { type: 'string', nullable: true },
            running_hours: { type: 'number', format: 'float', default: 0.00 },
            status: { type: 'string', enum: ['Active', 'Under Maintenance', 'Idle'], default: 'Active' },
            created_at: { type: 'string', format: 'date-time' },
            updated_at: { type: 'string', format: 'date-time' }
          }
        },
        Invoice: {
          type: 'object',
          required: ['customer_id', 'invoice_number'],
          properties: {
            id: { type: 'integer', example: 1 },
            job_card_id: { type: 'integer', nullable: true, example: 1 },
            customer_id: { type: 'integer', example: 1 },
            invoice_number: { type: 'string' },
            invoice_type: { type: 'string', enum: ['Tax Invoice', 'Proforma Invoice', 'Delivery Challan'], default: 'Tax Invoice' },
            subtotal: { type: 'number', format: 'float', default: 0.00 },
            tax_rate_pct: { type: 'number', format: 'float', default: 18.00 },
            tax_amount: { type: 'number', format: 'float', default: 0.00 },
            total_amount: { type: 'number', format: 'float', default: 0.00 },
            status: { type: 'string', enum: ['Unpaid', 'Partially Paid', 'Paid'], default: 'Unpaid' },
            created_at: { type: 'string', format: 'date-time' },
            updated_at: { type: 'string', format: 'date-time' }
          }
        },
        Payment: {
          type: 'object',
          required: ['customer_id', 'amount', 'payment_date'],
          properties: {
            id: { type: 'integer', example: 1 },
            payment_code: { type: 'string', example: 'PAY-2026-000001' },
            invoice_id: { type: 'integer', nullable: true, example: 1 },
            customer_id: { type: 'integer', example: 1 },
            amount: { type: 'number', format: 'float', default: 0.00 },
            payment_date: { type: 'string', format: 'date' },
            payment_mode: { type: 'string', enum: ['Cash', 'Bank Transfer', 'Cheque', 'UPI'], default: 'Bank Transfer' },
            reference_no: { type: 'string', nullable: true },
            created_at: { type: 'string', format: 'date-time' },
            updated_at: { type: 'string', format: 'date-time' }
          }
        },
        ProductionReport: {
          type: 'object',
          required: ['job_card_id', 'material_name', 'thickness', 'sheet_size', 'cut_length_m', 'cutting_time_seconds', 'punch_num', 'punch_time_seconds', 'total_time_seconds'],
          properties: {
            id: { type: 'integer', example: 1 },
            report_code: { type: 'string', example: 'PRD-000001' },
            job_card_id: { type: 'integer', example: 1 },
            build_time: { type: 'string', format: 'date-time' },
            trade_name: { type: 'string', nullable: true },
            job_num: { type: 'string', nullable: true },
            client_name: { type: 'string', nullable: true },
            plate_num: { type: 'string', nullable: true },
            material_name: { type: 'string' },
            thickness: { type: 'string' },
            sheet_size: { type: 'string' },
            cutting_size: { type: 'string', nullable: true },
            num_of_sheets: { type: 'integer', default: 1 },
            utilization_rate: { type: 'number', format: 'float', nullable: true },
            scrap_rate: { type: 'number', format: 'float', nullable: true },
            waste_weight_kg: { type: 'number', format: 'float', nullable: true },
            cut_length_m: { type: 'number', format: 'float' },
            cutting_time_seconds: { type: 'integer' },
            punch_num: { type: 'integer' },
            punch_time_seconds: { type: 'integer' },
            total_time_seconds: { type: 'integer' },
            sheet_price: { type: 'number', format: 'float', default: 0.000 },
            cutting_price: { type: 'number', format: 'float', default: 0.000 },
            working_price: { type: 'number', format: 'float', default: 0.000 },
            punch_price: { type: 'number', format: 'float', default: 0.000 },
            total_price: { type: 'number', format: 'float', default: 0.000 },
            nesting_layout_data: { type: 'string', nullable: true },
            created_at: { type: 'string', format: 'date-time' },
            updated_at: { type: 'string', format: 'date-time' }
          }
        },
        Role: {
          type: 'object',
          properties: {
            id: { type: 'integer', example: 1 },
            name: { type: 'string' },
            role_code: { type: 'string', example: 'ADMIN' },
            description: { type: 'string', nullable: true },
            status: { type: 'string', enum: ['Active', 'Inactive'] },
            is_system_role: { type: 'boolean' },
            created_by: { type: 'integer', nullable: true },
            updated_by: { type: 'integer', nullable: true },
            created_at: { type: 'string', format: 'date-time' },
            updated_at: { type: 'string', format: 'date-time' },
            deleted_at: { type: 'string', format: 'date-time', nullable: true },
          },
        },
        RoleMaster: {
          allOf: [
            { $ref: '#/components/schemas/Role' },
            {
              type: 'object',
              properties: {
                creator: {
                  type: 'object',
                  nullable: true,
                  properties: {
                    id: { type: 'string', format: 'uuid' },
                    username: { type: 'string' },
                    email: { type: 'string', format: 'email' },
                  },
                },
                updater: {
                  type: 'object',
                  nullable: true,
                  properties: {
                    id: { type: 'string', format: 'uuid' },
                    username: { type: 'string' },
                    email: { type: 'string', format: 'email' },
                  },
                },
              },
            },
          ],
        },
        RoleMasterCreate: {
          type: 'object',
          required: ['name'],
          properties: {
            name: { type: 'string', example: 'Warehouse Manager' },
            description: { type: 'string', example: 'Manages warehouse operations' },
            status: { type: 'string', enum: ['Active', 'Inactive'], default: 'Active' },
          },
        },
        RoleMasterUpdate: {
          type: 'object',
          properties: {
            name: { type: 'string', example: 'Warehouse Manager' },
            description: { type: 'string', example: 'Updated role description' },
            status: { type: 'string', enum: ['Active', 'Inactive'] },
          },
        },
        Permission: {
          type: 'object',
          properties: {
            id: { type: 'integer', example: 1 },
            module: { type: 'string', example: 'Users' },
            name: { type: 'string', example: 'View' },
            permission_code: { type: 'string', example: 'users.view' },
            description: { type: 'string', nullable: true },
            status: { type: 'string', enum: ['Active', 'Inactive'] },
            is_system_permission: { type: 'boolean' },
            created_by: { type: 'integer', nullable: true },
            updated_by: { type: 'integer', nullable: true },
            created_at: { type: 'string', format: 'date-time' },
            updated_at: { type: 'string', format: 'date-time' },
            deleted_at: { type: 'string', format: 'date-time', nullable: true },
          },
        },
        PermissionMaster: {
          allOf: [
            { $ref: '#/components/schemas/Permission' },
            {
              type: 'object',
              properties: {
                creator: {
                  type: 'object',
                  nullable: true,
                  properties: {
                    id: { type: 'integer' },
                    username: { type: 'string' },
                    email: { type: 'string', format: 'email' },
                  },
                },
                updater: {
                  type: 'object',
                  nullable: true,
                  properties: {
                    id: { type: 'integer' },
                    username: { type: 'string' },
                    email: { type: 'string', format: 'email' },
                  },
                },
              },
            },
          ],
        },
        PermissionMasterCreate: {
          type: 'object',
          required: ['module', 'name', 'permission_code'],
          properties: {
            module: { type: 'string', example: 'Users' },
            name: { type: 'string', example: 'View' },
            permission_code: { type: 'string', example: 'users.view' },
            description: { type: 'string', example: 'View user list and details' },
            status: { type: 'string', enum: ['Active', 'Inactive'], default: 'Active' },
          },
        },
        PermissionMasterUpdate: {
          type: 'object',
          properties: {
            module: { type: 'string', example: 'Users' },
            name: { type: 'string', example: 'View' },
            permission_code: { type: 'string', example: 'users.view' },
            description: { type: 'string', example: 'Updated description' },
            status: { type: 'string', enum: ['Active', 'Inactive'] },
          },
        },
        PermissionListResponse: {
          type: 'object',
          properties: {
            total: { type: 'integer' },
            page: { type: 'integer' },
            limit: { type: 'integer' },
            permissions: {
              type: 'array',
              items: { $ref: '#/components/schemas/PermissionMaster' },
            },
            groupedByModule: {
              type: 'object',
              additionalProperties: {
                type: 'array',
                items: { $ref: '#/components/schemas/PermissionMaster' },
              },
            },
          },
        },
        PermissionGroupedResponse: {
          type: 'object',
          properties: {
            total: { type: 'integer' },
            groupedByModule: {
              type: 'object',
              additionalProperties: {
                type: 'array',
                items: { $ref: '#/components/schemas/Permission' },
              },
            },
          },
        },
        PermissionModuleResponse: {
          type: 'object',
          properties: {
            module: { type: 'string', example: 'Users' },
            total: { type: 'integer' },
            permissions: {
              type: 'array',
              items: { $ref: '#/components/schemas/Permission' },
            },
          },
        },
        RolePermissionUpdateRequest: {
          type: 'object',
          required: ['permission_ids'],
          properties: {
            permission_ids: {
              type: 'array',
              items: { type: 'integer' },
              example: [1, 2, 3, 7],
              description: 'Full replacement set. Use an empty array to remove all permissions.',
            },
          },
        },
        RolePermissionAddRequest: {
          type: 'object',
          required: ['permission_ids'],
          properties: {
            permission_ids: {
              type: 'array',
              items: { type: 'integer' },
              example: [4, 5],
            },
          },
        },
        RolePermissionResponse: {
          type: 'object',
          properties: {
            role_id: { type: 'integer', example: 1 },
            role_name: { type: 'string', example: 'Admin' },
            role_code: { type: 'string', example: 'ADMIN' },
            permission_ids: {
              type: 'array',
              items: { type: 'integer' },
            },
            permissions: {
              type: 'array',
              items: { $ref: '#/components/schemas/Permission' },
            },
            groupedByModule: {
              type: 'object',
              additionalProperties: {
                type: 'array',
                items: { $ref: '#/components/schemas/Permission' },
              },
            },
          },
        },
        MyPermissionsResponse: {
          type: 'object',
          properties: {
            role_id: { type: 'integer', example: 1 },
            role_name: { type: 'string', example: 'Admin' },
            role_code: { type: 'string', example: 'ADMIN' },
            role_status: { type: 'string', enum: ['Active', 'Inactive'] },
            permissions: {
              type: 'array',
              items: { type: 'string', example: 'users.view' },
            },
          },
        },
        LoginRequest: {
          type: 'object',
          required: ['username', 'password'],
          properties: {
            username: { type: 'string', example: 'admin' },
            password: { type: 'string', format: 'password', example: 'admin123' },
          },
        },
        LoginResponse: {
          type: 'object',
          properties: {
            token: { type: 'string', description: 'JWT access token (12 hours)' },
            access_token: { type: 'string', description: 'Same as token' },
            refresh_token: { type: 'string', description: 'JWT refresh token (60 days)' },
            token_type: { type: 'string', example: 'Bearer' },
            expires_in: { type: 'integer', description: 'Access token lifetime in seconds', example: 43200 },
            user: {
              type: 'object',
              properties: {
                id: { type: 'integer', example: 1 },
                user_code: { type: 'string', example: 'USR-000001' },
                username: { type: 'string' },
                email: { type: 'string', format: 'email' },
                role: { type: 'string', example: 'Admin' },
                role_id: { type: 'integer', example: 1 },
                role_code: { type: 'string', example: 'ADMIN' },
              },
            },
          },
        },
        UnitMaster: {
          type: 'object',
          required: ['unit_name', 'short_name'],
          properties: {
            id: { type: 'integer', example: 1 },
            unit_code: { type: 'string', example: 'UNT-2026-000001' },
            unit_name: { type: 'string', example: 'Pieces' },
            short_name: { type: 'string', example: 'PCS' },
            created_at: { type: 'string', format: 'date-time' },
            updated_at: { type: 'string', format: 'date-time' }
          }
        },
        VendorMaster: {
          type: 'object',
          required: ['vendor_name'],
          properties: {
            id: { type: 'integer', example: 1 },
            vendor_code: { type: 'string', example: 'VND-2026-000001' },
            vendor_name: { type: 'string' },
            contact_person: { type: 'string', nullable: true },
            mobile: { type: 'string', nullable: true },
            email: { type: 'string', format: 'email', nullable: true },
            gst_number: { type: 'string', nullable: true },
            address: { type: 'string', nullable: true },
            city: { type: 'string', nullable: true },
            state: { type: 'string', nullable: true },
            status: { type: 'string', enum: ['Active', 'Inactive'], default: 'Active' },
            created_at: { type: 'string', format: 'date-time' },
            updated_at: { type: 'string', format: 'date-time' }
          }
        },
        ItemMaster: {
          type: 'object',
          required: ['item_name', 'unit_id'],
          properties: {
            id: { type: 'integer', example: 1 },
            item_code: { type: 'string', example: 'ITM-2026-000001' },
            item_name: { type: 'string' },
            description: { type: 'string', nullable: true },
            category: { type: 'string', nullable: true },
            unit_id: { type: 'integer', example: 1 },
            vendor_id: { type: 'integer', nullable: true, example: 1 },
            gst_applicable: { type: 'boolean', default: false },
            gst_percentage: { type: 'number', format: 'float', default: 0 },
            cgst_pct: { type: 'number', format: 'float', default: 0 },
            sgst_pct: { type: 'number', format: 'float', default: 0 },
            igst_pct: { type: 'number', format: 'float', default: 0 },
            created_at: { type: 'string', format: 'date-time' },
            updated_at: { type: 'string', format: 'date-time' }
          }
        },
        PurchaseOrderItem: {
          type: 'object',
          properties: {
            id: { type: 'integer', example: 1 },
            purchase_order_id: { type: 'integer', example: 1 },
            item_id: { type: 'integer', example: 1 },
            item_name: { type: 'string' },
            unit_id: { type: 'integer', example: 1 },
            quantity: { type: 'number', format: 'float' },
            quantity_received: { type: 'number', format: 'float' },
            thickness: { type: 'number', format: 'float' },
            thickness_unit: { type: 'string', example: 'mm' },
            thickness_mm: { type: 'number', format: 'float' },
            length_mm: { type: 'integer', example: 2500 },
            width_mm: { type: 'integer', example: 1250 },
            last_purchase_price: { type: 'number', format: 'float' },
            current_purchase_price: { type: 'number', format: 'float' },
            gst_applicable: { type: 'boolean' },
            gst_percentage: { type: 'number', format: 'float' },
            cgst_pct: { type: 'number', format: 'float' },
            sgst_pct: { type: 'number', format: 'float' },
            igst_pct: { type: 'number', format: 'float' },
            amount: { type: 'number', format: 'float' },
            cgst_amount: { type: 'number', format: 'float' },
            sgst_amount: { type: 'number', format: 'float' },
            igst_amount: { type: 'number', format: 'float' },
            total_gst: { type: 'number', format: 'float' },
            grand_total: { type: 'number', format: 'float' },
            created_at: { type: 'string', format: 'date-time' },
            updated_at: { type: 'string', format: 'date-time' }
          }
        },
        PurchaseOrder: {
          type: 'object',
          properties: {
            id: { type: 'integer', example: 1 },
            po_number: { type: 'string', example: 'PO-2026-000001' },
            vendor_id: { type: 'integer', example: 1 },
            po_date: { type: 'string', format: 'date' },
            expected_delivery_date: { type: 'string', format: 'date', nullable: true },
            remarks: { type: 'string', nullable: true },
            subtotal: { type: 'number', format: 'float' },
            total_gst: { type: 'number', format: 'float' },
            grand_total: { type: 'number', format: 'float' },
            items: {
              type: 'array',
              items: { $ref: '#/components/schemas/PurchaseOrderItem' }
            },
            created_at: { type: 'string', format: 'date-time' },
            updated_at: { type: 'string', format: 'date-time' }
          }
        },
        PurchaseOrderLineInput: {
          type: 'object',
          required: ['item_id', 'quantity', 'current_purchase_price', 'thickness', 'length_mm', 'width_mm'],
          properties: {
            item_id: { type: 'integer', example: 1 },
            quantity: { type: 'number', format: 'float', example: 10 },
            current_purchase_price: { type: 'number', format: 'float', example: 150.00 },
            thickness: { type: 'number', format: 'float', example: 1.5 },
            thickness_unit: { type: 'string', example: 'mm' },
            length_mm: { type: 'integer', example: 2500 },
            width_mm: { type: 'integer', example: 1250 },
            gst_applicable: { type: 'boolean' }
          }
        },
        PurchaseOrderCreate: {
          type: 'object',
          required: ['vendor_id', 'po_date', 'items'],
          properties: {
            vendor_id: { type: 'integer', example: 1 },
            po_date: { type: 'string', format: 'date' },
            expected_delivery_date: { type: 'string', format: 'date', nullable: true },
            remarks: { type: 'string', nullable: true },
            items: {
              type: 'array',
              items: { $ref: '#/components/schemas/PurchaseOrderLineInput' }
            }
          }
        }
      }
    },
    security: [
      {
        bearerAuth: [],
      },
    ],
  },
  apis: ['./src/routes/*.routes.js', './src/routes/*.js'],
};

const swaggerSpec = swaggerJsdoc(options);

module.exports = {
  swaggerUi,
  swaggerSpec,
};
