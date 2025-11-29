import React from "react";

interface NumberSelectorProps {
    selectedNumbers: number[];
    onToggleNumber: (num: number) => void;
    disabled?: boolean;
}

const NumberSelector: React.FC<NumberSelectorProps> = ({ 
    selectedNumbers, 
    onToggleNumber, 
    disabled = false 
}) => {
    return (
        <div className="grid grid-cols-10 gap-2">
            {Array.from({ length: 10 }, (_, i) => i).map((num) => {
                const isSelected = selectedNumbers.includes(num);
                return (
                    <button
                        key={num}
                        onClick={() => !disabled && onToggleNumber(num)}
                        disabled={disabled}
                        className={`
                            w-12 h-12 rounded-lg font-bold text-xl transition-all
                            ${isSelected
                                ? 'bg-zama-primary text-white shadow-md scale-105'
                                : 'bg-slate-100 dark:bg-zama-dark-hover text-slate-600 dark:text-slate-300 hover:bg-slate-200 dark:hover:bg-[#333]'
                            }
                            ${disabled ? 'opacity-50 cursor-not-allowed' : 'cursor-pointer'}
                        `}
                    >
                        {num}
                    </button>
                );
            })}
        </div>
    );
};

export default NumberSelector;

