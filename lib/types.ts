export type Json =
  | string
  | number
  | boolean
  | null
  | { [key: string]: Json | undefined }
  | Json[];

export type Database = {
  graphql_public: {
    Tables: {
      [_ in never]: never;
    };
    Views: {
      [_ in never]: never;
    };
    Functions: {
      graphql: {
        Args: {
          extensions?: Json;
          operationName?: string;
          query?: string;
          variables?: Json;
        };
        Returns: Json;
      };
    };
    Enums: {
      [_ in never]: never;
    };
    CompositeTypes: {
      [_ in never]: never;
    };
  };
  public: {
    Tables: {
      analises: {
        Row: {
          criado_em: string;
          id: number;
          mes: string;
          provisorio: boolean;
          resumo_json: NonNullable<Json>;
          texto_ia: string;
        };
        ComputedFields: never;
        Insert: {
          criado_em?: string;
          id?: number;
          mes: string;
          provisorio?: boolean;
          resumo_json: NonNullable<Json>;
          texto_ia: string;
        };
        Update: {
          criado_em?: string;
          id?: number;
          mes?: string;
          provisorio?: boolean;
          resumo_json?: NonNullable<Json>;
          texto_ia?: string;
        };
        Relationships: [];
      };
      categorias: {
        Row: {
          cor: string;
          id: number;
          nome: string;
          orcamento_mensal_centavos: number | null;
          ordem: number;
          tipo: string;
        };
        ComputedFields: never;
        Insert: {
          cor: string;
          id?: number;
          nome: string;
          orcamento_mensal_centavos?: number | null;
          ordem?: number;
          tipo: string;
        };
        Update: {
          cor?: string;
          id?: number;
          nome?: string;
          orcamento_mensal_centavos?: number | null;
          ordem?: number;
          tipo?: string;
        };
        Relationships: [];
      };
      configuracoes: {
        Row: {
          chave: string;
          valor: string;
        };
        ComputedFields: never;
        Insert: {
          chave: string;
          valor: string;
        };
        Update: {
          chave?: string;
          valor?: string;
        };
        Relationships: [];
      };
      contas: {
        Row: {
          id: number;
          nome: string;
          tipo: string;
        };
        ComputedFields: never;
        Insert: {
          id?: number;
          nome: string;
          tipo: string;
        };
        Update: {
          id?: number;
          nome?: string;
          tipo?: string;
        };
        Relationships: [];
      };
      importacoes: {
        Row: {
          arquivo: string;
          conta_id: number;
          criado_em: string;
          fatura_aberta: boolean;
          formato: string;
          id: number;
          linhas_lidas: number;
          linhas_novas: number;
        };
        ComputedFields: never;
        Insert: {
          arquivo: string;
          conta_id: number;
          criado_em?: string;
          fatura_aberta?: boolean;
          formato: string;
          id?: number;
          linhas_lidas: number;
          linhas_novas: number;
        };
        Update: {
          arquivo?: string;
          conta_id?: number;
          criado_em?: string;
          fatura_aberta?: boolean;
          formato?: string;
          id?: number;
          linhas_lidas?: number;
          linhas_novas?: number;
        };
        Relationships: [
          {
            foreignKeyName: "importacoes_conta_id_fkey";
            columns: ["conta_id"];
            isOneToOne: false;
            referencedRelation: "contas";
            referencedColumns: ["id"];
          },
        ];
      };
      regras: {
        Row: {
          categoria_id: number;
          criado_em: string;
          id: number;
          padrao: string;
        };
        ComputedFields: never;
        Insert: {
          categoria_id: number;
          criado_em?: string;
          id?: number;
          padrao: string;
        };
        Update: {
          categoria_id?: number;
          criado_em?: string;
          id?: number;
          padrao?: string;
        };
        Relationships: [
          {
            foreignKeyName: "regras_categoria_id_fkey";
            columns: ["categoria_id"];
            isOneToOne: false;
            referencedRelation: "categorias";
            referencedColumns: ["id"];
          },
        ];
      };
      transacoes: {
        Row: {
          categoria_id: number | null;
          confianca_ia: number | null;
          conta_id: number;
          criado_em: string;
          data: string;
          descricao: string;
          descricao_original: string;
          hash: string;
          id: number;
          ignorar_no_total: boolean;
          importacao_id: number | null;
          origem_categoria: string;
          precisa_revisao: boolean;
          valor_centavos: number;
        };
        ComputedFields: never;
        Insert: {
          categoria_id?: number | null;
          confianca_ia?: number | null;
          conta_id: number;
          criado_em?: string;
          data: string;
          descricao: string;
          descricao_original: string;
          hash: string;
          id?: number;
          ignorar_no_total?: boolean;
          importacao_id?: number | null;
          origem_categoria: string;
          precisa_revisao?: boolean;
          valor_centavos: number;
        };
        Update: {
          categoria_id?: number | null;
          confianca_ia?: number | null;
          conta_id?: number;
          criado_em?: string;
          data?: string;
          descricao?: string;
          descricao_original?: string;
          hash?: string;
          id?: number;
          ignorar_no_total?: boolean;
          importacao_id?: number | null;
          origem_categoria?: string;
          precisa_revisao?: boolean;
          valor_centavos?: number;
        };
        Relationships: [
          {
            foreignKeyName: "transacoes_categoria_id_fkey";
            columns: ["categoria_id"];
            isOneToOne: false;
            referencedRelation: "categorias";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "transacoes_conta_id_fkey";
            columns: ["conta_id"];
            isOneToOne: false;
            referencedRelation: "contas";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "transacoes_importacao_id_fkey";
            columns: ["importacao_id"];
            isOneToOne: false;
            referencedRelation: "importacoes";
            referencedColumns: ["id"];
          },
        ];
      };
    };
    Views: {
      [_ in never]: never;
    };
    Functions: {
      [_ in never]: never;
    };
    Enums: {
      [_ in never]: never;
    };
    CompositeTypes: {
      [_ in never]: never;
    };
  };
};

type DatabaseWithoutInternals = Omit<Database, "__InternalSupabase">;

type DefaultSchema = DatabaseWithoutInternals[Extract<
  keyof Database,
  "public"
>];

export type Tables<
  DefaultSchemaTableNameOrOptions extends
    | keyof (DefaultSchema["Tables"] & DefaultSchema["Views"])
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals;
  }
    ? keyof (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"] &
        DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Views"])
    : never) = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals;
}
  ? (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"] &
      DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Views"])[TableName] extends {
      Row: infer R;
    }
    ? R
    : never
  : DefaultSchemaTableNameOrOptions extends keyof (DefaultSchema["Tables"] &
        DefaultSchema["Views"])
    ? (DefaultSchema["Tables"] &
        DefaultSchema["Views"])[DefaultSchemaTableNameOrOptions] extends {
        Row: infer R;
      }
      ? R
      : never
    : never;

export type TablesInsert<
  DefaultSchemaTableNameOrOptions extends
    keyof DefaultSchema["Tables"] | { schema: keyof DatabaseWithoutInternals },
  TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals;
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never) = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals;
}
  ? DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"][TableName] extends {
      Insert: infer I;
    }
    ? I
    : never
  : DefaultSchemaTableNameOrOptions extends keyof DefaultSchema["Tables"]
    ? DefaultSchema["Tables"][DefaultSchemaTableNameOrOptions] extends {
        Insert: infer I;
      }
      ? I
      : never
    : never;

export type TablesUpdate<
  DefaultSchemaTableNameOrOptions extends
    keyof DefaultSchema["Tables"] | { schema: keyof DatabaseWithoutInternals },
  TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals;
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never) = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals;
}
  ? DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"][TableName] extends {
      Update: infer U;
    }
    ? U
    : never
  : DefaultSchemaTableNameOrOptions extends keyof DefaultSchema["Tables"]
    ? DefaultSchema["Tables"][DefaultSchemaTableNameOrOptions] extends {
        Update: infer U;
      }
      ? U
      : never
    : never;

export type Enums<
  DefaultSchemaEnumNameOrOptions extends
    keyof DefaultSchema["Enums"] | { schema: keyof DatabaseWithoutInternals },
  EnumName extends (DefaultSchemaEnumNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals;
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions["schema"]]["Enums"]
    : never) = never,
> = DefaultSchemaEnumNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals;
}
  ? DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions["schema"]]["Enums"][EnumName]
  : DefaultSchemaEnumNameOrOptions extends keyof DefaultSchema["Enums"]
    ? DefaultSchema["Enums"][DefaultSchemaEnumNameOrOptions]
    : never;

export type CompositeTypes<
  PublicCompositeTypeNameOrOptions extends
    | keyof DefaultSchema["CompositeTypes"]
    | { schema: keyof DatabaseWithoutInternals },
  CompositeTypeName extends (PublicCompositeTypeNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals;
  }
    ? keyof DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"]
    : never) = never,
> = PublicCompositeTypeNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals;
}
  ? DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"][CompositeTypeName]
  : PublicCompositeTypeNameOrOptions extends keyof DefaultSchema["CompositeTypes"]
    ? DefaultSchema["CompositeTypes"][PublicCompositeTypeNameOrOptions]
    : never;

export const Constants = {
  graphql_public: {
    Enums: {},
  },
  public: {
    Enums: {},
  },
} as const;
