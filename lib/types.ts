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
          origem: string;
          provisorio: boolean;
          resumo_cifrado: string;
          resumo_hash: string | null;
          texto_ia_cifrado: string;
        };
        ComputedFields: never;
        Insert: {
          criado_em?: string;
          id?: number;
          mes: string;
          origem?: string;
          provisorio?: boolean;
          resumo_cifrado: string;
          resumo_hash?: string | null;
          texto_ia_cifrado: string;
        };
        Update: {
          criado_em?: string;
          id?: number;
          mes?: string;
          origem?: string;
          provisorio?: boolean;
          resumo_cifrado?: string;
          resumo_hash?: string | null;
          texto_ia_cifrado?: string;
        };
        Relationships: [];
      };
      categorias: {
        Row: {
          cor: string;
          id: number;
          nome: string;
          orcamento_cifrado: string | null;
          ordem: number;
          tipo: string;
        };
        ComputedFields: never;
        Insert: {
          cor: string;
          id?: number;
          nome: string;
          orcamento_cifrado?: string | null;
          ordem?: number;
          tipo: string;
        };
        Update: {
          cor?: string;
          id?: number;
          nome?: string;
          orcamento_cifrado?: string | null;
          ordem?: number;
          tipo?: string;
        };
        Relationships: [];
      };
      compromissos: {
        Row: {
          conta_id: number;
          data: string;
          descricao_cifrada: string;
          id: number;
          mes_referencia: string;
          valor_cifrado: string;
        };
        ComputedFields: never;
        Insert: {
          conta_id: number;
          data: string;
          descricao_cifrada: string;
          id?: number;
          mes_referencia: string;
          valor_cifrado: string;
        };
        Update: {
          conta_id?: number;
          data?: string;
          descricao_cifrada?: string;
          id?: number;
          mes_referencia?: string;
          valor_cifrado?: string;
        };
        Relationships: [
          {
            foreignKeyName: "compromissos_conta_id_fkey";
            columns: ["conta_id"];
            isOneToOne: false;
            referencedRelation: "contas";
            referencedColumns: ["id"];
          },
        ];
      };
      configuracoes: {
        Row: {
          chave: string;
          valor_cifrado: string | null;
        };
        ComputedFields: never;
        Insert: {
          chave: string;
          valor_cifrado?: string | null;
        };
        Update: {
          chave?: string;
          valor_cifrado?: string | null;
        };
        Relationships: [];
      };
      contas: {
        Row: {
          banco: string | null;
          dia_vencimento: number | null;
          historico_completo: boolean;
          id: number;
          nome: string;
          pluggy_hash: string | null;
          saldo_cifrado: string | null;
          saldo_em: string | null;
          tipo: string;
        };
        ComputedFields: never;
        Insert: {
          banco?: string | null;
          dia_vencimento?: number | null;
          historico_completo?: boolean;
          id?: number;
          nome: string;
          pluggy_hash?: string | null;
          saldo_cifrado?: string | null;
          saldo_em?: string | null;
          tipo: string;
        };
        Update: {
          banco?: string | null;
          dia_vencimento?: number | null;
          historico_completo?: boolean;
          id?: number;
          nome?: string;
          pluggy_hash?: string | null;
          saldo_cifrado?: string | null;
          saldo_em?: string | null;
          tipo?: string;
        };
        Relationships: [];
      };
      duplicados_ignorados: {
        Row: {
          chave_hash: string;
          criado_em: string;
        };
        ComputedFields: never;
        Insert: {
          chave_hash: string;
          criado_em?: string;
        };
        Update: {
          chave_hash?: string;
          criado_em?: string;
        };
        Relationships: [];
      };
      emails_autorizados: {
        Row: {
          criado_em: string;
          email: string;
        };
        ComputedFields: never;
        Insert: {
          criado_em?: string;
          email: string;
        };
        Update: {
          criado_em?: string;
          email?: string;
        };
        Relationships: [];
      };
      fixos: {
        Row: {
          criado_em: string;
          id: number;
          padrao_cifrado: string;
          padrao_hash: string;
        };
        ComputedFields: never;
        Insert: {
          criado_em?: string;
          id?: number;
          padrao_cifrado: string;
          padrao_hash: string;
        };
        Update: {
          criado_em?: string;
          id?: number;
          padrao_cifrado?: string;
          padrao_hash?: string;
        };
        Relationships: [];
      };
      importacoes: {
        Row: {
          arquivo_cifrado: string;
          conta_id: number;
          criado_em: string;
          fatura_aberta: boolean;
          formato: string;
          id: number;
          linhas_lidas: number;
          linhas_novas: number;
          periodo_fim: string | null;
          periodo_inicio: string | null;
          vencimento: string | null;
        };
        ComputedFields: never;
        Insert: {
          arquivo_cifrado: string;
          conta_id: number;
          criado_em?: string;
          fatura_aberta?: boolean;
          formato: string;
          id?: number;
          linhas_lidas: number;
          linhas_novas: number;
          periodo_fim?: string | null;
          periodo_inicio?: string | null;
          vencimento?: string | null;
        };
        Update: {
          arquivo_cifrado?: string;
          conta_id?: number;
          criado_em?: string;
          fatura_aberta?: boolean;
          formato?: string;
          id?: number;
          linhas_lidas?: number;
          linhas_novas?: number;
          periodo_fim?: string | null;
          periodo_inicio?: string | null;
          vencimento?: string | null;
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
          padrao_cifrado: string;
          padrao_hash: string;
        };
        ComputedFields: never;
        Insert: {
          categoria_id: number;
          criado_em?: string;
          id?: number;
          padrao_cifrado: string;
          padrao_hash: string;
        };
        Update: {
          categoria_id?: number;
          criado_em?: string;
          id?: number;
          padrao_cifrado?: string;
          padrao_hash?: string;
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
      reserva_movimentos: {
        Row: {
          criado_em: string;
          data: string;
          id: number;
          posicao_id: number;
          tipo: string;
          valor_cifrado: string;
        };
        ComputedFields: never;
        Insert: {
          criado_em?: string;
          data: string;
          id?: number;
          posicao_id: number;
          tipo: string;
          valor_cifrado: string;
        };
        Update: {
          criado_em?: string;
          data?: string;
          id?: number;
          posicao_id?: number;
          tipo?: string;
          valor_cifrado?: string;
        };
        Relationships: [
          {
            foreignKeyName: "reserva_movimentos_posicao_id_fkey";
            columns: ["posicao_id"];
            isOneToOne: false;
            referencedRelation: "reserva_posicoes";
            referencedColumns: ["id"];
          },
        ];
      };
      reserva_posicoes: {
        Row: {
          atualizado_em: string;
          cor: string;
          extrato_desde: string | null;
          id: number;
          instituicao_cifrada: string | null;
          liquidez: string;
          nome_cifrado: string;
          ordem: number;
          recebe_extrato: boolean;
          saldo_cifrado: string;
          status: string;
        };
        ComputedFields: never;
        Insert: {
          atualizado_em?: string;
          cor?: string;
          extrato_desde?: string | null;
          id?: number;
          instituicao_cifrada?: string | null;
          liquidez: string;
          nome_cifrado: string;
          ordem?: number;
          recebe_extrato?: boolean;
          saldo_cifrado: string;
          status: string;
        };
        Update: {
          atualizado_em?: string;
          cor?: string;
          extrato_desde?: string | null;
          id?: number;
          instituicao_cifrada?: string | null;
          liquidez?: string;
          nome_cifrado?: string;
          ordem?: number;
          recebe_extrato?: boolean;
          saldo_cifrado?: string;
          status?: string;
        };
        Relationships: [];
      };
      sincronizacoes: {
        Row: {
          atualizado_no_banco_em: string | null;
          consentimento_ate: string | null;
          erro: string | null;
          id: number;
          iniciado_em: string;
          inseridas: number;
          origem: string;
          removidas: number;
          situacao: string;
        };
        ComputedFields: never;
        Insert: {
          atualizado_no_banco_em?: string | null;
          consentimento_ate?: string | null;
          erro?: string | null;
          id?: number;
          iniciado_em?: string;
          inseridas?: number;
          origem: string;
          removidas?: number;
          situacao: string;
        };
        Update: {
          atualizado_no_banco_em?: string | null;
          consentimento_ate?: string | null;
          erro?: string | null;
          id?: number;
          iniciado_em?: string;
          inseridas?: number;
          origem?: string;
          removidas?: number;
          situacao?: string;
        };
        Relationships: [];
      };
      transacoes: {
        Row: {
          alternativas_ia: number[] | null;
          categoria_ia: number | null;
          categoria_id: number | null;
          confianca_ia: number | null;
          conta_id: number;
          criado_em: string;
          data: string;
          descricao_cifrada: string;
          descricao_original_cifrada: string;
          entre_contas: boolean;
          hash: string;
          ia_versao: number | null;
          id: number;
          ignorar_no_total: boolean;
          importacao_id: number | null;
          mes_referencia: string;
          origem_categoria: string;
          precisa_revisao: boolean;
          valor_cifrado: string;
        };
        ComputedFields: never;
        Insert: {
          alternativas_ia?: number[] | null;
          categoria_ia?: number | null;
          categoria_id?: number | null;
          confianca_ia?: number | null;
          conta_id: number;
          criado_em?: string;
          data: string;
          descricao_cifrada: string;
          descricao_original_cifrada: string;
          entre_contas?: boolean;
          hash: string;
          ia_versao?: number | null;
          id?: number;
          ignorar_no_total?: boolean;
          importacao_id?: number | null;
          mes_referencia: string;
          origem_categoria: string;
          precisa_revisao?: boolean;
          valor_cifrado: string;
        };
        Update: {
          alternativas_ia?: number[] | null;
          categoria_ia?: number | null;
          categoria_id?: number | null;
          confianca_ia?: number | null;
          conta_id?: number;
          criado_em?: string;
          data?: string;
          descricao_cifrada?: string;
          descricao_original_cifrada?: string;
          entre_contas?: boolean;
          hash?: string;
          ia_versao?: number | null;
          id?: number;
          ignorar_no_total?: boolean;
          importacao_id?: number | null;
          mes_referencia?: string;
          origem_categoria?: string;
          precisa_revisao?: boolean;
          valor_cifrado?: string;
        };
        Relationships: [
          {
            foreignKeyName: "transacoes_categoria_ia_fkey";
            columns: ["categoria_ia"];
            isOneToOne: false;
            referencedRelation: "categorias";
            referencedColumns: ["id"];
          },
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
      transacoes_apagadas: {
        Row: {
          criado_em: string;
          hash: string;
        };
        ComputedFields: never;
        Insert: {
          criado_em?: string;
          hash: string;
        };
        Update: {
          criado_em?: string;
          hash?: string;
        };
        Relationships: [];
      };
    };
    Views: {
      [_ in never]: never;
    };
    Functions: {
      hook_antes_de_criar_usuario: { Args: { event: Json }; Returns: Json };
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
