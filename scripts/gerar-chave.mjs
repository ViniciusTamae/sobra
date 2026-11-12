#!/usr/bin/env node
// Gera uma chave mestra para DATA_ENCRYPTION_KEY (32 bytes aleatórios em base64).
// Guarde num gerenciador de senhas: sem ela, os dados cifrados não podem ser lidos.
import { randomBytes } from "node:crypto";
console.log(randomBytes(32).toString("base64"));
