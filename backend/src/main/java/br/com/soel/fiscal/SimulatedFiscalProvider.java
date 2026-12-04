
package br.com.soel.fiscal;

import org.springframework.stereotype.Component;

@Component
public class SimulatedFiscalProvider implements FiscalProvider {

    public String environment() {
        return "LOCAL_TEST";
    }

    public String issue(long saleId) {
        return "TESTE-SEM-VALOR-FISCAL-" + saleId;
    }
}
